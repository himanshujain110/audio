import fs from "node:fs";
import path from "node:path";
import {
  RTCPeerConnection,
  RTCRtpCodecParameters,
  isPaddingOnlyRtpPacket,
  type MediaStreamTrack,
  type RTCIceCandidate,
  type RTCRtpTransceiver,
  type RtpPacket,
} from "werift";
import { MediaRecorder } from "werift/nonstandard";
import {
  ICE_DISCONNECT_GRACE_MS,
  MAX_PENDING_ICE,
  type CallRole,
  type IceCandidateInit,
  type IceServerConfig,
} from "../types/call.js";
import { mergeCallRecordings } from "./recordingMerge.js";

export type IceCandidateHandler = (
  role: CallRole,
  candidate: IceCandidateInit,
) => void;

export type BridgeFatalHandler = (role: CallRole, detail: string) => void;

const OPUS_CODEC = new RTCRtpCodecParameters({
  mimeType: "audio/opus",
  clockRate: 48000,
  channels: 2,
});

function toWeriftIceServers(servers: IceServerConfig[]) {
  return servers.map((s) => ({
    urls: s.urls,
    username: s.username,
    credential: s.credential,
  }));
}

function candidateToInit(candidate: RTCIceCandidate): IceCandidateInit {
  return {
    candidate: candidate.candidate,
    sdpMid: candidate.sdpMid,
    sdpMLineIndex: candidate.sdpMLineIndex,
    usernameFragment: candidate.usernameFragment ?? undefined,
  };
}

/**
 * Server-side SFU bridge: one werift PC per participant.
 * Forwards Opus RTP both ways and records each incoming track to disk.
 */
export class CallBridge {
  readonly callId: string;
  readonly callDir: string | null;

  private readonly callerPc: RTCPeerConnection;
  private readonly calleePc: RTCPeerConnection;
  private readonly callerTransceiver: RTCRtpTransceiver;
  private readonly calleeTransceiver: RTCRtpTransceiver;

  private readonly pendingIce: Record<CallRole, IceCandidateInit[]> = {
    caller: [],
    callee: [],
  };
  private readonly remoteReady: Record<CallRole, boolean> = {
    caller: false,
    callee: false,
  };
  private readonly offerHandled: Record<CallRole, boolean> = {
    caller: false,
    callee: false,
  };
  private readonly offerLocks: Record<CallRole, Promise<string> | null> = {
    caller: null,
    callee: null,
  };
  private readonly disconnectTimers: Record<
    CallRole,
    ReturnType<typeof setTimeout> | null
  > = {
    caller: null,
    callee: null,
  };
  private readonly rtpUnsubscribers: Array<() => void> = [];
  private readonly recorderErrorUnsubs: Array<() => void> = [];
  private readonly recorders = new Map<CallRole, MediaRecorder>();
  private closed = false;
  private fatalReported = false;

  callerTrack: MediaStreamTrack | null = null;
  calleeTrack: MediaStreamTrack | null = null;

  constructor(
    callId: string,
    iceServers: IceServerConfig[],
    private readonly onIceCandidate: IceCandidateHandler,
    /** Directory to record into, or null to only relay audio (no disk writes). */
    recordingsRoot: string | null,
    private readonly onFatal?: BridgeFatalHandler,
  ) {
    this.callId = callId;
    this.callDir = recordingsRoot ? path.join(recordingsRoot, callId) : null;
    if (this.callDir) {
      fs.mkdirSync(this.callDir, { recursive: true });
    }

    const ice = toWeriftIceServers(iceServers);

    this.callerPc = this.createPc(ice, "caller");
    this.calleePc = this.createPc(ice, "callee");

    this.callerTransceiver = this.callerPc.addTransceiver("audio", {
      direction: "sendrecv",
    });
    this.calleeTransceiver = this.calleePc.addTransceiver("audio", {
      direction: "sendrecv",
    });

    this.wireTrackForwarding(this.callerPc, "caller", this.calleeTransceiver);
    this.wireTrackForwarding(this.calleePc, "callee", this.callerTransceiver);
  }

  private createPc(
    iceServers: ReturnType<typeof toWeriftIceServers>,
    role: CallRole,
  ): RTCPeerConnection {
    const pc = new RTCPeerConnection({
      iceServers,
      codecs: {
        audio: [OPUS_CODEC],
        video: [],
      },
    });

    pc.onicecandidate = ({ candidate }) => {
      if (!candidate || this.closed) return;
      this.onIceCandidate(role, candidateToInit(candidate));
    };

    pc.onconnectionstatechange = () => {
      if (this.closed) return;
      const state = pc.connectionState;
      console.log(`[webrtc] ${this.callId} ${role} connectionState=${state}`);

      if (state === "failed") {
        this.reportFatal(role, "connectionState=failed");
        return;
      }

      if (state === "disconnected") {
        this.armDisconnectTimer(role);
        return;
      }

      if (state === "connected" || state === "connecting") {
        this.clearDisconnectTimer(role);
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (this.closed) return;
      const state = pc.iceConnectionState;
      console.log(`[webrtc] ${this.callId} ${role} iceConnectionState=${state}`);
      if (state === "failed") {
        this.reportFatal(role, "iceConnectionState=failed");
      }
    };

    return pc;
  }

  private armDisconnectTimer(role: CallRole): void {
    this.clearDisconnectTimer(role);
    this.disconnectTimers[role] = setTimeout(() => {
      this.disconnectTimers[role] = null;
      if (this.closed) return;
      this.reportFatal(
        role,
        `disconnected > ${ICE_DISCONNECT_GRACE_MS}ms`,
      );
    }, ICE_DISCONNECT_GRACE_MS);
  }

  private clearDisconnectTimer(role: CallRole): void {
    const timer = this.disconnectTimers[role];
    if (timer) {
      clearTimeout(timer);
      this.disconnectTimers[role] = null;
    }
  }

  private clearAllDisconnectTimers(): void {
    this.clearDisconnectTimer("caller");
    this.clearDisconnectTimer("callee");
  }

  private reportFatal(role: CallRole, detail: string): void {
    if (this.closed || this.fatalReported) return;
    this.fatalReported = true;
    console.warn(`[webrtc] ${this.callId} fatal (${role}): ${detail}`);
    this.onFatal?.(role, detail);
  }

  private wireTrackForwarding(
    pc: RTCPeerConnection,
    role: CallRole,
    targetTransceiver: RTCRtpTransceiver,
  ): void {
    pc.ontrack = (ev) => {
      if (this.closed) return;
      const track = ev.track;
      if (role === "caller") this.callerTrack = track;
      else this.calleeTrack = track;

      console.log(`[webrtc] ${this.callId} ontrack from ${role}`);
      this.startRecorder(role, track);

      const sub = track.onReceiveRtp.subscribe((rtp: RtpPacket) => {
        if (this.closed) return;
        if (isPaddingOnlyRtpPacket(rtp)) return;

        const targetPt = targetTransceiver.sender.codec?.payloadType;
        if (targetPt !== undefined && rtp.header.payloadType !== targetPt) {
          rtp.header.payloadType = targetPt;
        }

        void targetTransceiver.sender.sendRtp(rtp).catch(() => {
          /* peer not ready yet — drop */
        });
      });

      this.rtpUnsubscribers.push(() => sub.unSubscribe());
    };
  }

  private startRecorder(role: CallRole, track: MediaStreamTrack): void {
    if (!this.callDir || this.closed || this.recorders.has(role)) return;

    const filePath = path.join(this.callDir, `${role}.webm`);
    try {
      const recorder = new MediaRecorder({
        path: filePath,
        tracks: [track],
        numOfTracks: 1,
        disableLipSync: true,
        disableNtp: false,
      });

      const errSub = recorder.onError.subscribe((err) => {
        console.error(`[record] ${this.callId} ${role} error`, err);
      });
      this.recorderErrorUnsubs.push(() => errSub.unSubscribe());

      this.recorders.set(role, recorder);
      console.log(`[record] ${this.callId} recording ${role} → ${filePath}`);
    } catch (err) {
      console.error(`[record] failed to start ${role} recorder`, err);
    }
  }

  private async stopRecorders(): Promise<void> {
    const entries = [...this.recorders.entries()];
    this.recorders.clear();

    for (const unsub of this.recorderErrorUnsubs) {
      try {
        unsub();
      } catch {
        /* ignore */
      }
    }
    this.recorderErrorUnsubs.length = 0;

    await Promise.all(
      entries.map(async ([role, recorder]) => {
        try {
          await recorder.stop();
          console.log(`[record] ${this.callId} stopped ${role}`);
        } catch (err) {
          console.error(`[record] stop failed for ${role}`, err);
        }
      }),
    );
  }

  private pcFor(role: CallRole): RTCPeerConnection {
    return role === "caller" ? this.callerPc : this.calleePc;
  }

  async handleOffer(role: CallRole, sdp: string): Promise<string> {
    if (this.closed) throw new Error("CallBridge is closed");

    if (this.offerHandled[role]) {
      throw new Error(`Offer already handled for ${role}`);
    }

    if (this.offerLocks[role]) {
      return this.offerLocks[role]!;
    }

    const work = this.doHandleOffer(role, sdp);
    this.offerLocks[role] = work;
    try {
      return await work;
    } finally {
      this.offerLocks[role] = null;
    }
  }

  private async doHandleOffer(role: CallRole, sdp: string): Promise<string> {
    const pc = this.pcFor(role);
    await pc.setRemoteDescription({ type: "offer", sdp });
    this.remoteReady[role] = true;
    this.offerHandled[role] = true;
    await this.flushIce(role);

    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    const localSdp = pc.localDescription?.sdp;
    if (!localSdp) throw new Error("Failed to create SDP answer");
    return localSdp;
  }

  async addIceCandidate(
    role: CallRole,
    candidate: IceCandidateInit | null,
  ): Promise<void> {
    if (this.closed) return;

    if (!this.remoteReady[role]) {
      if (candidate?.candidate) {
        const queue = this.pendingIce[role];
        if (queue.length >= MAX_PENDING_ICE) {
          console.warn(
            `[webrtc] ${this.callId} pending ICE overflow (${role}), dropping`,
          );
          return;
        }
        queue.push(candidate);
      }
      return;
    }

    const pc = this.pcFor(role);
    if (!candidate || !candidate.candidate) {
      try {
        await pc.addIceCandidate();
      } catch {
        /* end-of-candidates is best-effort */
      }
      return;
    }

    await pc.addIceCandidate({
      candidate: candidate.candidate,
      sdpMid: candidate.sdpMid ?? undefined,
      sdpMLineIndex: candidate.sdpMLineIndex ?? undefined,
      usernameFragment: candidate.usernameFragment ?? undefined,
    });
  }

  private async flushIce(role: CallRole): Promise<void> {
    const pc = this.pcFor(role);
    const queued = this.pendingIce[role].splice(0);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate({
          candidate: candidate.candidate,
          sdpMid: candidate.sdpMid ?? undefined,
          sdpMLineIndex: candidate.sdpMLineIndex ?? undefined,
          usernameFragment: candidate.usernameFragment ?? undefined,
        });
      } catch (err) {
        console.warn(`[webrtc] ${this.callId} bad queued ICE (${role})`, err);
      }
    }
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;

    this.clearAllDisconnectTimers();
    this.pendingIce.caller = [];
    this.pendingIce.callee = [];

    // Finalize recordings before tearing down the peer connections
    await this.stopRecorders();

    for (const unsub of this.rtpUnsubscribers) {
      try {
        unsub();
      } catch {
        /* ignore */
      }
    }
    this.rtpUnsubscribers.length = 0;

    this.callerPc.onicecandidate = null;
    this.calleePc.onicecandidate = null;
    this.callerPc.ontrack = null;
    this.calleePc.ontrack = null;
    this.callerPc.onconnectionstatechange = null;
    this.calleePc.onconnectionstatechange = null;
    this.callerPc.oniceconnectionstatechange = null;
    this.calleePc.oniceconnectionstatechange = null;

    try {
      await this.callerPc.close();
    } catch {
      /* ignore */
    }
    try {
      await this.calleePc.close();
    } catch {
      /* ignore */
    }

    this.callerTrack = null;
    this.calleeTrack = null;

    if (this.callDir) {
      await mergeCallRecordings(this.callDir);

      // Drop empty call folders (e.g. connected but no media ever arrived)
      try {
        const left = fs.readdirSync(this.callDir);
        if (left.length === 0) {
          fs.rmdirSync(this.callDir);
        }
      } catch {
        /* ignore */
      }
    }

    console.log(`[webrtc] ${this.callId} bridge closed`);
  }
}
