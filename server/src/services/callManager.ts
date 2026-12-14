import { randomUUID } from "node:crypto";
import type { Server, Socket } from "socket.io";
import { config } from "../config.js";
import {
  deleteSession,
  findUsersByIdentity,
  getUserByToken,
} from "./authService.js";
import {
  recordCallAnswered,
  recordCallEnded,
  recordCallRinging,
} from "./callRecords.js";
import type {
  CallEndReason,
  CallMedia,
  CallOutcome,
  CallRole,
  CallSession,
  ClientToServerEvents,
  IceCandidateInit,
  ServerToClientEvents,
  SocketData,
  UsersOnlinePayload,
} from "../types/call.js";
import type { StorageService } from "./storageService.js";
import { CallBridge } from "./webrtcBridge.js";

export type AppServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

export type AppSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

/** Signed-in sockets. Presence goes only here, never to anonymous visitors. */
const ONLINE_ROOM = "online";

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Presence + call state machine + WebRTC bridge lifecycle.
 */
export class CallManager {
  /** userId -> socketId */
  private readonly users = new Map<string, string>();
  /** socketId -> userId */
  private readonly socketToUser = new Map<string, string>();
  /** callId -> session */
  private readonly calls = new Map<string, CallSession>();
  /** userId -> callId (at most one active call per user) */
  private readonly userCall = new Map<string, string>();
  /** userId -> display profile for contacts and call screens */
  private readonly profiles = new Map<string, { name: string; avatar: string | null }>();
  /** callIds currently being cleaned up (idempotent) */
  private readonly cleaning = new Set<string>();
  /** Cleanups in flight, so shutdown can wait for recordings to finish */
  private readonly pendingCleanups = new Set<Promise<void>>();
  /** Set once the server starts shutting down: no new calls */
  private closing = false;

  constructor(
    private readonly io: AppServer,
    private readonly storage: StorageService,
  ) {}

  getOnlineUserCount(): number {
    return this.users.size;
  }

  getActiveCallCount(): number {
    let count = 0;
    for (const call of this.calls.values()) {
      if (call.state === "ringing" || call.state === "connected") count += 1;
    }
    return count;
  }

  private displayName(userId: string): string {
    return this.profiles.get(userId)?.name || userId;
  }

  private displayAvatar(userId: string): string | null {
    return this.profiles.get(userId)?.avatar ?? null;
  }

  /** A user changed their profile picture: show it to everyone online now. */
  updateAvatar(userId: string, avatar: string | null): void {
    const profile = this.profiles.get(userId);
    if (!profile) return;
    profile.avatar = avatar;
    this.broadcastOnlineUsers();
  }

  private getOnlineUsersPayload(): UsersOnlinePayload {
    // Sent to every connected user, so only what the contact list needs:
    // never emails or other contact details.
    const users = [...this.users.keys()]
      .map((userId) => {
        const profile = this.profiles.get(userId);
        return {
          userId,
          name: profile?.name || userId,
          avatar: profile?.avatar ?? null,
          busy: this.userCall.has(userId),
        };
      })
      .sort(
        (a, b) =>
          a.name.localeCompare(b.name) || a.userId.localeCompare(b.userId),
      );
    return { users };
  }

  private broadcastOnlineUsers(): void {
    this.io.to(ONLINE_ROOM).emit("users:online", this.getOnlineUsersPayload());
  }

  attach(socket: AppSocket): void {
    socket.on("user:register", (payload) => this.onRegister(socket, payload));
    socket.on("user:logout", () => this.onLogout(socket));
    socket.on("call:initiate", (payload) => this.onInitiate(socket, payload));
    socket.on("call:accept", (payload) => this.onAccept(socket, payload));
    socket.on("call:reject", (payload) => this.onReject(socket, payload));
    socket.on("call:end", (payload) => this.onEnd(socket, payload));
    socket.on("call:camera", (payload) => this.onCamera(socket, payload));
    socket.on("call:network", (payload) => this.onNetwork(socket, payload));
    socket.on("net:ping", (ack) => {
      if (typeof ack === "function") ack();
    });
    socket.on("webrtc:offer", (payload) => this.onOffer(socket, payload));
    socket.on("webrtc:ice-candidate", (payload) =>
      this.onIceCandidate(socket, payload),
    );
    socket.on("disconnect", () => this.onDisconnect(socket));
  }

  // ---------------------------------------------------------------------------
  // Presence
  // ---------------------------------------------------------------------------

  private onRegister(
    socket: AppSocket,
    payload: { token?: unknown },
  ): void {
    void this.registerOnline(socket, payload);
  }

  private async registerOnline(
    socket: AppSocket,
    payload: { token?: unknown },
  ): Promise<void> {
    if (!isNonEmptyString(payload?.token)) {
      socket.emit("user:error", { message: "Sign in required" });
      return;
    }

    const token = payload.token.trim();
    let user;
    try {
      user = await getUserByToken(token);
    } catch (err) {
      console.error("[auth] session lookup failed", err);
      socket.emit("user:error", { message: "Could not sign in" });
      return;
    }
    if (!user) {
      socket.emit("user:error", { message: "Session expired. Sign in again." });
      return;
    }

    const existingSocketId = this.users.get(user.id);
    if (existingSocketId && existingSocketId !== socket.id) {
      socket.emit("user:error", {
        message: "This account is already signed in",
      });
      return;
    }

    this.clearSocketRegistration(socket);

    this.users.set(user.id, socket.id);
    this.socketToUser.set(socket.id, user.id);
    this.profiles.set(user.id, { name: user.name, avatar: user.avatar });
    socket.data.userId = user.id;
    socket.data.name = user.name;
    socket.data.email = user.email;
    socket.data.token = token;
    void socket.join(ONLINE_ROOM);

    socket.emit("user:registered", {
      userId: user.id,
      name: user.name,
      email: user.email,
      avatar: user.avatar,
      iceServers: config.iceServers,
    });
    // Includes this socket, now that it is in the room.
    this.broadcastOnlineUsers();

    console.log(`[call] online ${user.email} (${socket.id})`);
  }

  private onLogout(socket: AppSocket): void {
    const token = socket.data.token;
    this.leave(socket, "logout");
    if (token) {
      void deleteSession(token).catch((err: unknown) => {
        console.error("[auth] logout failed", err);
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Call signaling
  // ---------------------------------------------------------------------------

  private onInitiate(
    socket: AppSocket,
    payload: { to?: unknown; video?: unknown },
  ): void {
    void this.initiateCall(socket, payload);
  }

  private async initiateCall(
    socket: AppSocket,
    payload: { to?: unknown; video?: unknown },
  ): Promise<void> {
    const callerId = socket.data.userId;
    if (!callerId) {
      socket.emit("user:error", { message: "Sign in before calling" });
      return;
    }
    if (this.closing) {
      socket.emit("user:error", {
        message: "Server is restarting. Try again in a moment.",
      });
      return;
    }

    if (!isNonEmptyString(payload?.to)) {
      socket.emit("user:error", { message: "Enter a name or email" });
      return;
    }

    const raw = payload.to.trim();
    if (raw.length > 254) {
      socket.emit("user:error", { message: "That name or email is too long" });
      return;
    }

    let matches;
    try {
      matches = await findUsersByIdentity(raw);
    } catch (err) {
      console.error("[call] user lookup failed", err);
      socket.emit("user:error", { message: "Could not look up that user" });
      return;
    }
    if (socket.data.userId !== callerId || this.closing) return;

    if (matches.length === 0) {
      socket.emit("user:error", {
        message: "No account found for that name or email",
      });
      return;
    }
    if (matches.length > 1) {
      socket.emit("user:error", {
        message: "More than one person has that name. Use their email.",
      });
      return;
    }

    const target = matches[0];
    if (!target || target.id === callerId) {
      socket.emit("user:error", { message: "Cannot call yourself" });
      return;
    }

    const calleeId = target.id;
    if (this.userCall.has(callerId)) {
      socket.emit("call:busy", { to: target.name });
      return;
    }

    const calleeSocketId = this.users.get(calleeId);
    if (!calleeSocketId) {
      socket.emit("call:unavailable", { to: target.name });
      return;
    }

    if (this.userCall.has(calleeId)) {
      socket.emit("call:busy", { to: target.name });
      return;
    }

    const callId = randomUUID();
    const media: CallMedia = payload?.video === true ? "video" : "audio";
    const session: CallSession = {
      callId,
      callerId,
      calleeId,
      callerSocketId: socket.id,
      calleeSocketId,
      state: "ringing",
      media,
      createdAt: Date.now(),
    };

    session.ringTimer = setTimeout(() => {
      this.onRingTimeout(callId);
    }, config.ringTimeoutMs);

    this.calls.set(callId, session);
    this.userCall.set(callerId, callId);
    this.userCall.set(calleeId, callId);

    void recordCallRinging(this.participantsOf(session)).catch((err: unknown) => {
      // Not fatal: the record is written in full when the call ends.
      console.error(`[call] could not save call record ${callId}`, err);
    });

    socket.emit("call:ringing", {
      callId,
      to: target.name,
      toAvatar: this.displayAvatar(calleeId) ?? target.avatar,
      media,
    });
    this.io.to(calleeSocketId).emit("call:incoming", {
      callId,
      from: this.displayName(callerId),
      fromAvatar: this.displayAvatar(callerId),
      media,
    });
    this.broadcastOnlineUsers();

    console.log(`[call] ${callId} ringing (${media}) ${callerId} → ${calleeId}`);
  }

  private onAccept(
    socket: AppSocket,
    payload: { callId?: unknown; video?: unknown; reason?: unknown },
  ): void {
    const userId = socket.data.userId;
    if (!userId || !isNonEmptyString(payload?.callId)) return;

    const session = this.calls.get(payload.callId);
    if (!session || session.state !== "ringing") return;
    if (session.calleeId !== userId) return;
    if (this.cleaning.has(session.callId) || this.closing) return;

    if (session.ringTimer) {
      clearTimeout(session.ringTimer);
      session.ringTimer = undefined;
    }

    // A video call answered "voice only" (the callee's internet is too slow
    // for video, or they chose to) becomes a voice call for both: the bridge
    // is built for it, so neither side sends or waits for a picture.
    let downgraded: "network" | "choice" | undefined;
    if (session.media === "video" && payload.video === false) {
      session.media = "audio";
      downgraded = payload.reason === "choice" ? "choice" : "network";
    }

    session.state = "connected";
    session.answeredAt = Date.now();
    void recordCallAnswered(
      session.callId,
      new Date(session.answeredAt),
      session.media,
    ).catch(
      (err: unknown) => {
        // Not fatal: the record is written in full when the call ends.
        console.error(`[call] could not mark call answered ${session.callId}`, err);
      },
    );
    session.bridge = new CallBridge(
      session.callId,
      config.iceServers,
      (role, candidate) => {
        // Session may have been cleaned while ICE was gathering
        if (this.cleaning.has(session.callId) || session.state !== "connected") {
          return;
        }
        const socketId =
          role === "caller"
            ? session.callerSocketId
            : session.calleeSocketId;
        this.io.to(socketId).emit("webrtc:ice-candidate", {
          callId: session.callId,
          candidate,
        });
      },
      config.recordingsDir,
      (role, detail) => {
        this.failConnectedCall(session.callId, `${role}: ${detail}`);
      },
      session.media,
    );

    const accepted = {
      callId: session.callId,
      media: session.media,
      ...(downgraded ? { downgraded } : {}),
    };
    this.io.to(session.callerSocketId).emit("call:accepted", accepted);
    this.io.to(session.calleeSocketId).emit("call:accepted", accepted);

    this.broadcastOnlineUsers();
    console.log(`[call] ${session.callId} accepted by ${userId}`);
  }

  private onReject(
    socket: AppSocket,
    payload: { callId?: unknown },
  ): void {
    const userId = socket.data.userId;
    if (!userId || !isNonEmptyString(payload?.callId)) return;

    const session = this.calls.get(payload.callId);
    if (!session || session.state !== "ringing") return;
    if (userId !== session.callerId && userId !== session.calleeId) return;
    if (this.cleaning.has(session.callId)) return;

    const otherSocketId =
      userId === session.callerId
        ? session.calleeSocketId
        : session.callerSocketId;

    session.state = "rejected";
    session.outcome = userId === session.calleeId ? "declined" : "cancelled";
    this.io.to(otherSocketId).emit("call:rejected", {
      callId: session.callId,
      by: this.displayName(userId),
    });

    console.log(`[call] ${session.callId} rejected by ${userId}`);
    void this.cleanupCall(session.callId, "rejected");
  }

  private onEnd(
    socket: AppSocket,
    payload: { callId?: unknown },
  ): void {
    const userId = socket.data.userId;
    if (!userId || !isNonEmptyString(payload?.callId)) return;

    const session = this.calls.get(payload.callId);
    if (!session) return;
    if (userId !== session.callerId && userId !== session.calleeId) return;
    if (this.cleaning.has(session.callId)) return;

    if (session.state === "ringing") {
      this.onReject(socket, { callId: payload.callId });
      return;
    }

    if (session.state !== "connected") return;

    const otherSocketId =
      userId === session.callerId
        ? session.calleeSocketId
        : session.callerSocketId;

    session.state = "ended";
    session.outcome = "completed";
    this.io.to(otherSocketId).emit("call:ended", {
      callId: session.callId,
      reason: "hangup",
    });

    console.log(`[call] ${session.callId} ended by ${userId}`);
    void this.cleanupCall(session.callId, "hangup");
  }

  /** Tell the other person the camera went on or off, so they see a picture or a name. */
  private onCamera(
    socket: AppSocket,
    payload: { callId?: unknown; on?: unknown },
  ): void {
    const userId = socket.data.userId;
    if (!userId || !isNonEmptyString(payload?.callId)) return;
    if (typeof payload.on !== "boolean") return;

    const session = this.calls.get(payload.callId);
    if (!session || session.state !== "connected" || session.media !== "video") return;
    const role = this.roleFor(session, userId);
    if (!role) return;

    const otherSocketId =
      role === "caller" ? session.calleeSocketId : session.callerSocketId;
    this.io.to(otherSocketId).emit("call:camera", {
      callId: session.callId,
      on: payload.on,
    });
  }

  /** Pass one side's view of the connection to the other side. */
  private onNetwork(socket: AppSocket, payload: unknown): void {
    const userId = socket.data.userId;
    const p = payload as Record<string, unknown> | null;
    if (!userId || !p || !isNonEmptyString(p.callId)) return;
    const levels = ["good", "fair", "poor", "bad"] as const;
    const level = levels.find((l) => l === p.level);
    if (!level) return;

    const session = this.calls.get(p.callId);
    if (!session || session.state !== "connected") return;
    const role = this.roleFor(session, userId);
    if (!role) return;

    // Relay only known fields, as plain bounded numbers.
    const num = (v: unknown, max: number) =>
      typeof v === "number" && Number.isFinite(v) ? Math.min(Math.max(v, 0), max) : undefined;
    const weak = p.weak === "up" || p.weak === "down" || p.weak === "both" ? p.weak : null;
    const otherSocketId =
      role === "caller" ? session.calleeSocketId : session.callerSocketId;
    this.io.to(otherSocketId).emit("call:network", {
      callId: session.callId,
      level,
      weak,
      recvKbps: num(p.recvKbps, 100_000),
      loss: num(p.loss, 1),
      fps: num(p.fps, 120),
      videoPaused: p.videoPaused === true,
    });
  }

  private onRingTimeout(callId: string): void {
    const session = this.calls.get(callId);
    if (!session || session.state !== "ringing") return;
    if (this.cleaning.has(callId)) return;

    session.state = "timeout";
    session.outcome = "missed";
    this.io.to(session.callerSocketId).emit("call:timeout", { callId });
    this.io.to(session.calleeSocketId).emit("call:timeout", { callId });

    console.log(`[call] ${callId} timed out`);
    void this.cleanupCall(callId, "timeout");
  }

  private onDisconnect(socket: AppSocket): void {
    this.leave(socket, "disconnect");
  }

  private leave(socket: AppSocket, reason: "disconnect" | "logout"): void {
    const userId = this.socketToUser.get(socket.id) ?? socket.data.userId;
    if (!userId) return;

    const callId = this.userCall.get(userId);
    if (callId) {
      const session = this.calls.get(callId);
      if (
        session &&
        (session.state === "ringing" || session.state === "connected") &&
        !this.cleaning.has(callId)
      ) {
        const otherSocketId =
          userId === session.callerId
            ? session.calleeSocketId
            : session.callerSocketId;

        if (session.state === "ringing") {
          // Treat as reject/cancel — do NOT run storage finalize
          session.state = "rejected";
          // Caller left: they gave up. Callee left: they never answered.
          session.outcome =
            userId === session.callerId ? "cancelled" : "missed";
          this.io.to(otherSocketId).emit("call:rejected", {
            callId: session.callId,
            by: this.displayName(userId),
          });
          console.log(
            `[call] ${session.callId} closed (ringing) — ${userId} disconnected`,
          );
          void this.cleanupCall(session.callId, "rejected");
        } else {
          session.state = "ended";
          session.outcome = "completed";
          this.io.to(otherSocketId).emit("call:ended", {
            callId: session.callId,
            reason: "disconnect",
          });
          console.log(
            `[call] ${session.callId} closed — ${userId} disconnected`,
          );
          void this.cleanupCall(session.callId, "disconnect");
        }
      }
    }

    this.clearSocketRegistration(socket);
    console.log(`[call] ${reason} ${userId} (${socket.id})`);
  }

  /** ICE / connection failure from CallBridge */
  private failConnectedCall(callId: string, detail: string): void {
    const session = this.calls.get(callId);
    if (!session || session.state !== "connected") return;
    if (this.cleaning.has(callId)) return;

    session.state = "ended";
    session.outcome = "failed";
    const payload = { callId, reason: "failed" as const };
    this.io.to(session.callerSocketId).emit("call:ended", payload);
    this.io.to(session.calleeSocketId).emit("call:ended", payload);

    console.warn(`[call] ${callId} failed: ${detail}`);
    void this.cleanupCall(callId, "failed");
  }

  // ---------------------------------------------------------------------------
  // WebRTC signaling
  // ---------------------------------------------------------------------------

  private roleFor(session: CallSession, userId: string): CallRole | null {
    if (userId === session.callerId) return "caller";
    if (userId === session.calleeId) return "callee";
    return null;
  }

  private onOffer(
    socket: AppSocket,
    payload: { callId?: unknown; sdp?: unknown },
  ): void {
    const userId = socket.data.userId;
    if (
      !userId ||
      !isNonEmptyString(payload?.callId) ||
      !isNonEmptyString(payload?.sdp)
    ) {
      return;
    }

    const session = this.calls.get(payload.callId);
    if (!session || session.state !== "connected" || !session.bridge) return;
    if (this.cleaning.has(session.callId)) return;

    const role = this.roleFor(session, userId);
    if (!role) return;

    const callId = session.callId;
    void session.bridge
      .handleOffer(role, payload.sdp)
      .then((answerSdp) => {
        if (this.cleaning.has(callId)) return;
        socket.emit("webrtc:answer", {
          callId,
          sdp: answerSdp,
        });
      })
      .catch((err: unknown) => {
        console.error(`[webrtc] offer failed for ${callId} (${role})`, err);
        socket.emit("user:error", {
          message: "WebRTC negotiation failed",
        });
        this.failConnectedCall(callId, `offer failed (${role})`);
      });
  }

  private onIceCandidate(
    socket: AppSocket,
    payload: { callId?: unknown; candidate?: unknown },
  ): void {
    const userId = socket.data.userId;
    if (!userId || !isNonEmptyString(payload?.callId)) return;

    const session = this.calls.get(payload.callId);
    if (!session || session.state !== "connected" || !session.bridge) return;
    if (this.cleaning.has(session.callId)) return;

    const role = this.roleFor(session, userId);
    if (!role) return;

    const candidate =
      payload.candidate === null || payload.candidate === undefined
        ? null
        : (payload.candidate as IceCandidateInit);

    void session.bridge.addIceCandidate(role, candidate).catch((err: unknown) => {
      console.warn(`[webrtc] ICE add failed for ${session.callId}`, err);
    });
  }

  // ---------------------------------------------------------------------------
  // Cleanup
  // ---------------------------------------------------------------------------

  private participantsOf(session: CallSession) {
    return {
      callId: session.callId,
      callerId: session.callerId,
      calleeId: session.calleeId,
      callerName: this.displayName(session.callerId),
      calleeName: this.displayName(session.calleeId),
      media: session.media,
      startedAt: new Date(session.createdAt),
    };
  }

  /** Fallback when a transition did not set an outcome. */
  private static outcomeFor(
    session: CallSession,
    reason: CallEndReason,
  ): CallOutcome {
    if (reason === "failed") return "failed";
    return session.answeredAt ? "completed" : "missed";
  }

  private cleanupCall(callId: string, reason: CallEndReason): Promise<void> {
    if (this.cleaning.has(callId)) return Promise.resolve();
    this.cleaning.add(callId);
    const work = this.runCleanup(callId, reason).finally(() => {
      this.cleaning.delete(callId);
      this.pendingCleanups.delete(work);
    });
    this.pendingCleanups.add(work);
    return work;
  }

  private async runCleanup(
    callId: string,
    reason: CallEndReason,
  ): Promise<void> {
    const session = this.calls.get(callId);
    if (!session) return;

    if (session.ringTimer) {
      clearTimeout(session.ringTimer);
      session.ringTimer = undefined;
    }

    // Release user↔call mapping early so new calls can start while
    // bridge close / storage finalize are still running.
    this.userCall.delete(session.callerId);
    this.userCall.delete(session.calleeId);

    // Stops recorders and merges; must finish before storage saves.
    if (session.bridge) {
      try {
        await session.bridge.close();
      } catch (err) {
        console.error(`[call] bridge close failed for ${callId}`, err);
      }
      session.bridge = null;
    }

    try {
      await recordCallEnded({
        ...this.participantsOf(session),
        answeredAt: session.answeredAt ? new Date(session.answeredAt) : undefined,
        endedAt: new Date(),
        outcome: session.outcome ?? CallManager.outcomeFor(session, reason),
        endReason: reason,
      });
    } catch (err) {
      console.error(`[call] could not save call end ${callId}`, err);
    }

    // Only answered calls had media to save.
    if (session.answeredAt) {
      try {
        await this.storage.saveCallRecordings(callId);
      } catch (err) {
        console.error(`[storage] save failed for ${callId}`, err);
      }
    }

    this.calls.delete(callId);
    this.broadcastOnlineUsers();
  }

  /** True while a call's files may still be written (live or finalizing). */
  isCallActive(callId: string): boolean {
    return this.calls.has(callId);
  }

  /**
   * Ends every live call and waits for recordings to be finalized and saved,
   * so a restart or deploy does not leave broken files. Refuses new calls.
   */
  async shutdown(): Promise<void> {
    this.closing = true;
    for (const session of this.calls.values()) {
      if (session.state !== "ringing" && session.state !== "connected") continue;
      if (this.cleaning.has(session.callId)) continue;
      session.outcome = session.answeredAt ? "completed" : "missed";
      session.state = "ended";
      const payload = { callId: session.callId, reason: "shutdown" as const };
      this.io.to(session.callerSocketId).emit("call:ended", payload);
      this.io.to(session.calleeSocketId).emit("call:ended", payload);
      void this.cleanupCall(session.callId, "shutdown");
    }
    await Promise.allSettled([...this.pendingCleanups]);
  }

  private clearSocketRegistration(socket: AppSocket): void {
    const previousUserId = this.socketToUser.get(socket.id);
    let removed = false;
    if (previousUserId) {
      const mapped = this.users.get(previousUserId);
      if (mapped === socket.id) {
        this.users.delete(previousUserId);
        this.profiles.delete(previousUserId);
        removed = true;
      }
      this.socketToUser.delete(socket.id);
    }
    socket.data.userId = undefined;
    socket.data.name = undefined;
    socket.data.email = undefined;
    socket.data.token = undefined;
    void socket.leave(ONLINE_ROOM);
    if (removed) {
      this.broadcastOnlineUsers();
    }
  }
}
