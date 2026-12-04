import { randomUUID } from "node:crypto";
import type { Server, Socket } from "socket.io";
import { config } from "../config.js";
import type {
  CallEndReason,
  CallRole,
  CallSession,
  ClientToServerEvents,
  IceCandidateInit,
  ServerToClientEvents,
  SocketData,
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

const USER_ID_RE = /^[a-zA-Z0-9_-]{1,32}$/;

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
  /** callIds currently being cleaned up (idempotent) */
  private readonly cleaning = new Set<string>();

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

  private getOnlineUsersPayload() {
    const users = [...this.users.keys()]
      .sort((a, b) => a.localeCompare(b))
      .map((userId) => ({
        userId,
        busy: this.userCall.has(userId),
      }));
    return { users };
  }

  private broadcastOnlineUsers(): void {
    this.io.emit("users:online", this.getOnlineUsersPayload());
  }

  attach(socket: AppSocket): void {
    socket.on("user:register", (payload) => this.onRegister(socket, payload));
    socket.on("call:initiate", (payload) => this.onInitiate(socket, payload));
    socket.on("call:accept", (payload) => this.onAccept(socket, payload));
    socket.on("call:reject", (payload) => this.onReject(socket, payload));
    socket.on("call:end", (payload) => this.onEnd(socket, payload));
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
    payload: { userId?: unknown },
  ): void {
    if (!isNonEmptyString(payload?.userId)) {
      socket.emit("user:error", { message: "userId is required" });
      return;
    }

    const userId = payload.userId.trim();
    if (!USER_ID_RE.test(userId)) {
      socket.emit("user:error", {
        message: "userId must be 1–32 chars (letters, numbers, _ or -)",
      });
      return;
    }

    const existingSocketId = this.users.get(userId);
    if (existingSocketId && existingSocketId !== socket.id) {
      socket.emit("user:error", { message: "userId already online" });
      return;
    }

    // Re-register same socket is fine (idempotent / reconnect)
    this.clearSocketRegistration(socket);

    this.users.set(userId, socket.id);
    this.socketToUser.set(socket.id, userId);
    socket.data.userId = userId;

    socket.emit("user:registered", {
      userId,
      iceServers: config.iceServers,
    });
    // Send current list to this socket, then broadcast to everyone
    socket.emit("users:online", this.getOnlineUsersPayload());
    this.broadcastOnlineUsers();

    console.log(`[call] registered ${userId} (${socket.id})`);
  }

  // ---------------------------------------------------------------------------
  // Call signaling
  // ---------------------------------------------------------------------------

  private onInitiate(
    socket: AppSocket,
    payload: { to?: unknown },
  ): void {
    const callerId = socket.data.userId;
    if (!callerId) {
      socket.emit("user:error", { message: "Register before calling" });
      return;
    }

    if (!isNonEmptyString(payload?.to)) {
      socket.emit("user:error", { message: "to (userId) is required" });
      return;
    }

    const calleeId = payload.to.trim();
    if (!USER_ID_RE.test(calleeId)) {
      socket.emit("user:error", { message: "Invalid target userId" });
      return;
    }

    if (calleeId === callerId) {
      socket.emit("user:error", { message: "Cannot call yourself" });
      return;
    }

    if (this.userCall.has(callerId)) {
      socket.emit("call:busy", { to: calleeId });
      return;
    }

    const calleeSocketId = this.users.get(calleeId);
    if (!calleeSocketId) {
      socket.emit("call:unavailable", { to: calleeId });
      return;
    }

    if (this.userCall.has(calleeId)) {
      socket.emit("call:busy", { to: calleeId });
      return;
    }

    const callId = randomUUID();
    const session: CallSession = {
      callId,
      callerId,
      calleeId,
      callerSocketId: socket.id,
      calleeSocketId,
      state: "ringing",
      createdAt: Date.now(),
    };

    session.ringTimer = setTimeout(() => {
      this.onRingTimeout(callId);
    }, config.ringTimeoutMs);

    this.calls.set(callId, session);
    this.userCall.set(callerId, callId);
    this.userCall.set(calleeId, callId);

    socket.emit("call:ringing", { callId, to: calleeId });
    this.io.to(calleeSocketId).emit("call:incoming", {
      callId,
      from: callerId,
    });
    this.broadcastOnlineUsers();

    console.log(`[call] ${callId} ringing ${callerId} → ${calleeId}`);
  }

  private onAccept(
    socket: AppSocket,
    payload: { callId?: unknown },
  ): void {
    const userId = socket.data.userId;
    if (!userId || !isNonEmptyString(payload?.callId)) return;

    const session = this.calls.get(payload.callId);
    if (!session || session.state !== "ringing") return;
    if (session.calleeId !== userId) return;
    if (this.cleaning.has(session.callId)) return;

    if (session.ringTimer) {
      clearTimeout(session.ringTimer);
      session.ringTimer = undefined;
    }

    session.state = "connected";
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
    );

    this.io.to(session.callerSocketId).emit("call:accepted", {
      callId: session.callId,
    });
    this.io.to(session.calleeSocketId).emit("call:accepted", {
      callId: session.callId,
    });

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
    this.io.to(otherSocketId).emit("call:rejected", {
      callId: session.callId,
      by: userId,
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
    this.io.to(otherSocketId).emit("call:ended", {
      callId: session.callId,
      reason: "hangup",
    });

    console.log(`[call] ${session.callId} ended by ${userId}`);
    void this.cleanupCall(session.callId, "hangup");
  }

  private onRingTimeout(callId: string): void {
    const session = this.calls.get(callId);
    if (!session || session.state !== "ringing") return;
    if (this.cleaning.has(callId)) return;

    session.state = "timeout";
    this.io.to(session.callerSocketId).emit("call:timeout", { callId });
    this.io.to(session.calleeSocketId).emit("call:timeout", { callId });

    console.log(`[call] ${callId} timed out`);
    void this.cleanupCall(callId, "timeout");
  }

  private onDisconnect(socket: AppSocket): void {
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
          this.io.to(otherSocketId).emit("call:rejected", {
            callId: session.callId,
            by: userId,
          });
          console.log(
            `[call] ${session.callId} closed (ringing) — ${userId} disconnected`,
          );
          void this.cleanupCall(session.callId, "rejected");
        } else {
          session.state = "ended";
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
    console.log(`[call] unregistered ${userId} (${socket.id})`);
  }

  /** ICE / connection failure from CallBridge */
  private failConnectedCall(callId: string, detail: string): void {
    const session = this.calls.get(callId);
    if (!session || session.state !== "connected") return;
    if (this.cleaning.has(callId)) return;

    session.state = "ended";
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

  private async cleanupCall(
    callId: string,
    reason: CallEndReason,
  ): Promise<void> {
    if (this.cleaning.has(callId)) return;
    this.cleaning.add(callId);

    try {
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

      if (session.bridge) {
        try {
          await session.bridge.close();
        } catch (err) {
          console.error(`[call] bridge close failed for ${callId}`, err);
        }
        session.bridge = null;
      }

      // Only finalize storage for calls that reached connected (had media)
      if (
        reason === "hangup" ||
        reason === "disconnect" ||
        reason === "failed"
      ) {
        try {
          await this.storage.saveCallRecordings(callId);
        } catch (err) {
          console.error(`[storage] save failed for ${callId}`, err);
        }
      }

      this.calls.delete(callId);
      this.broadcastOnlineUsers();
    } finally {
      this.cleaning.delete(callId);
    }
  }

  private clearSocketRegistration(socket: AppSocket): void {
    const previousUserId = this.socketToUser.get(socket.id);
    let removed = false;
    if (previousUserId) {
      const mapped = this.users.get(previousUserId);
      if (mapped === socket.id) {
        this.users.delete(previousUserId);
        removed = true;
      }
      this.socketToUser.delete(socket.id);
    }
    socket.data.userId = undefined;
    if (removed) {
      this.broadcastOnlineUsers();
    }
  }
}
