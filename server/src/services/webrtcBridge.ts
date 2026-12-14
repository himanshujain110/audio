import fs from "node:fs";
import path from "node:path";
import {
  MediaStream,
  RTCPeerConnection,
  RTCRtpCodecParameters,
  isPaddingOnlyRtpPacket,
  useNACK,
  usePLI,
  useSdesMid,
  useVP8,
  type MediaStreamTrack,
  type RTCIceCandidate,
  type RTCRtpTransceiver,
  type RtpPacket,
} from "werift";
import { MediaRecorder } from "werift/nonstandard";
import {
  ICE_DISCONNECT_GRACE_MS,
  MAX_PENDING_ICE,
  type CallMedia,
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

/**
 * VP8: every browser encodes it, the bridge can forward it untouched and the
 * WebM recorder writes it. NACK lets each leg repair lost packets and PLI
 * lets a viewer (or the recorder) ask for a fresh keyframe.
 *
 * No transport-wide CC: werift stamps arrival times in the JS event loop, so
 * packets handled in a burst look like queueing delay and the browser's
 * delay-based estimator throttles video to ~100 kbps even on a fast link.
 * Without it the browser ramps on packet loss alone, which tracks real links.
 */
const VP8_CODEC = useVP8({
  rtcpFeedback: [useNACK(), usePLI()],
  // werift leaves codec parameters out of its answer, so the client adds
  // the start bitrate itself (from its measured speed) before applying it.
});

/** Keyframe requests to one camera, at most this often (a burst helps no one). */
const KEYFRAME_REQUEST_MIN_GAP_MS = 300;

/** Start a recording with the tracks that have arrived after this long. */
const RECORDER_START_FALLBACK_MS = 3_000;

type MediaKind = "audio" | "video";

function otherRole(role: CallRole): CallRole {
  return role === "caller" ? "callee" : "caller";
}

/**
 * Which kinds an SDP offer says the browser will send (a=sendrecv / a=sendonly
 * on a live m-line). A video call where the camera could not start still
 * offers video, so this is what the recording should wait for.
 */
function sendingKinds(sdp: string): Set<MediaKind> {
  const kinds = new Set<MediaKind>();
  const sections = sdp.split(/\r?\n(?=m=)/);
  for (const section of sections) {
    const m = /^m=(audio|video) (\d+)/.exec(section);
    if (!m) continue;
    const kind = m[1] as MediaKind;
    const port = Number(m[2]);
    const direction =
      /^a=(sendrecv|sendonly|recvonly|inactive)\s*$/m.exec(section)?.[1] ?? "sendrecv";
    const bundledOnly = /a=bundle-only/.test(section);
    if (port === 0 && !bundledOnly) continue;
    if (direction === "sendrecv" || direction === "sendonly") kinds.add(kind);
  }
  return kinds;
}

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

interface RoleTransceivers {
  audio: RTCRtpTransceiver;
  /** Only on video calls */
  video: RTCRtpTransceiver | null;
}

/**
 * Server-side SFU bridge: one werift PC per participant.
 * Forwards RTP (Opus, and VP8 on video calls) both ways and records what
 * each participant sends to `{role}.webm`.
 */
export class CallBridge {
  readonly callId: string;
  readonly callDir: string;
  readonly media: CallMedia;

  private readonly callerPc: RTCPeerConnection;
  private readonly calleePc: RTCPeerConnection;
  private readonly transceivers: Record<CallRole, RoleTransceivers>;

  /** Tracks each participant sends, as they arrive */
  private readonly incoming: Record<CallRole, MediaStreamTrack[]> = {
    caller: [],
    callee: [],
  };
  /** What each participant's offer said it will send; null until the offer */
  private readonly expectedKinds: Record<CallRole, Set<MediaKind> | null> = {
    caller: null,
    callee: null,
  };
  private readonly lastKeyframeRequest: Record<CallRole, number> = {
    caller: 0,
    callee: 0,
  };
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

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

  constructor(
    callId: string,
    iceServers: IceServerConfig[],
    private readonly onIceCandidate: IceCandidateHandler,
    recordingsRoot: string,
    private readonly onFatal?: BridgeFatalHandler,
    media: CallMedia = "audio",
  ) {
    this.callId = callId;
    this.media = media;
    this.callDir = path.join(recordingsRoot, callId);
    fs.mkdirSync(this.callDir, { recursive: true });

    const ice = toWeriftIceServers(iceServers);

    this.callerPc = this.createPc(ice, "caller");
    this.calleePc = this.createPc(ice, "callee");

    // Audio first, then video: the order browsers offer them in.
    this.transceivers = {
      caller: this.addTransceivers(this.callerPc),
      callee: this.addTransceivers(this.calleePc),
    };

    this.wireTrackForwarding(this.callerPc, "caller");
    this.wireTrackForwarding(this.calleePc, "callee");
    this.wireKeyframeRequests();
  }

  private addTransceivers(pc: RTCPeerConnection): RoleTransceivers {
    if (this.media !== "video") {
      return {
        audio: pc.addTransceiver("audio", { direction: "sendrecv" }),
        video: null,
      };
    }
    // One stream for voice and picture: browsers only lip-sync tracks that
    // arrive in the same stream.
    const streams = [new MediaStream()];
    return {
      audio: pc.addTransceiver("audio", { direction: "sendrecv", streams }),
      video: pc.addTransceiver("video", { direction: "sendrecv", streams }),
    };
  }

  private createPc(
    iceServers: ReturnType<typeof toWeriftIceServers>,
    role: CallRole,
  ): RTCPeerConnection {
    const video = this.media === "video";
    const pc = new RTCPeerConnection({
      iceServers,
      codecs: {
        audio: [OPUS_CODEC],
        video: video ? [VP8_CODEC] : [],
      },
      // Voice calls keep exactly the setup they always had.
      ...(video
        ? {
            headerExtensions: {
              audio: [useSdesMid()],
              video: [useSdesMid()],
            },
          }
        : {}),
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

      // This person can now see the other: start them on a fresh keyframe
      // instead of waiting for the next one.
      if (state === "connected") {
        this.requestKeyframe(otherRole(role), true);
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

  private wireTrackForwarding(pc: RTCPeerConnection, role: CallRole): void {
    const target = this.transceivers[otherRole(role)];

    pc.ontrack = (ev) => {
      if (this.closed) return;
      const track = ev.track;
      const kind = track.kind as MediaKind;
      const targetTransceiver = kind === "video" ? target.video : target.audio;
      if (!targetTransceiver) {
        console.warn(`[webrtc] ${this.callId} unexpected ${kind} track from ${role}`);
        return;
      }

      this.incoming[role].push(track);
      console.log(`[webrtc] ${this.callId} ontrack ${kind} from ${role}`);
      this.maybeStartRecorder(role);

      const sender = targetTransceiver.sender;
      const sub = track.onReceiveRtp.subscribe((rtp: RtpPacket) => {
        if (this.closed) return;
        if (isPaddingOnlyRtpPacket(rtp)) return;

        const targetPt = sender.codec?.payloadType;
        if (targetPt !== undefined && rtp.header.payloadType !== targetPt) {
          rtp.header.payloadType = targetPt;
        }

        void sender.sendRtp(rtp).catch(() => {
          /* peer not ready yet — drop */
        });
      });

      this.rtpUnsubscribers.push(() => sub.unSubscribe());
    };
  }

  /**
   * A viewer that lost a frame asks the bridge (its sender) for a keyframe:
   * pass the request on to the camera it is watching. Without this, one lost
   * packet would freeze the picture until the next periodic keyframe.
   */
  private wireKeyframeRequests(): void {
    for (const viewer of ["caller", "callee"] as const) {
      const video = this.transceivers[viewer].video;
      if (!video) continue;
      const source = otherRole(viewer);
      const sub = video.sender.onKeyFrameRequest.subscribe(() => {
        this.requestKeyframe(source);
      });
      this.rtpUnsubscribers.push(() => sub.unSubscribe());
    }
  }

  /** Ask `role`'s camera for a keyframe (PLI). */
  private requestKeyframe(role: CallRole, force = false): void {
    if (this.closed) return;
    const receiver = this.transceivers[role].video?.receiver;
    const track = this.incoming[role].find((t) => t.kind === "video");
    if (!receiver || track?.ssrc === undefined) return;

    const now = Date.now();
    if (!force && now - this.lastKeyframeRequest[role] < KEYFRAME_REQUEST_MIN_GAP_MS) {
      return;
    }
    this.lastKeyframeRequest[role] = now;
    void receiver.sendRtcpPLI(track.ssrc).catch(() => {
      /* not connected yet: the next request will do */
    });
  }

  private later(ms: number, fn: () => void): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (!this.closed) fn();
    }, ms);
    this.timers.add(timer);
  }

  /**
   * Records once every kind the offer promised has a track, so a video
   * call's file holds voice and picture together, in sync.
   */
  private maybeStartRecorder(role: CallRole, fallback = false): void {
    if (this.closed || this.recorders.has(role)) return;
    const expected = this.expectedKinds[role];
    if (!expected) return;

    const tracks = this.incoming[role].filter((t) =>
      expected.has(t.kind as MediaKind),
    );
    const complete = [...expected].every((kind) =>
      tracks.some((t) => t.kind === kind),
    );
    if (tracks.length === 0 || (!complete && !fallback)) return;

    this.startRecorder(role, tracks);
  }

  private startRecorder(role: CallRole, tracks: MediaStreamTrack[]): void {
    if (this.closed || this.recorders.has(role)) return;

    const filePath = path.join(this.callDir, `${role}.webm`);
    const hasVideo = tracks.some((t) => t.kind === "video");
    try {
      const recorder = new MediaRecorder({
        path: filePath,
        tracks,
        numOfTracks: tracks.length,
        // Voice only: exactly as before. With a picture, keep lips and
        // voice in step, and start writing soon even if the camera is slow.
        disableLipSync: !hasVideo,
        disableNtp: false,
        ...(hasVideo
          ? {
              width: 1280,
              height: 720,
              lipsync: { startTimeout: 3_000 },
              // A file is not live: wait up to 1.5 s for packets the bridge
              // asked the browser to resend (NACK). With the default 200 ms,
              // on a slow line a resent packet came too late and the
              // recording broke up until the next keyframe.
              jitterBuffer: { latency: 1_500 },
            }
          : {}),
      });

      const errSub = recorder.onError.subscribe((err) => {
        console.error(`[record] ${this.callId} ${role} error`, err);
      });
      this.recorderErrorUnsubs.push(() => errSub.unSubscribe());

      this.recorders.set(role, recorder);
      const kinds = tracks.map((t) => t.kind).join("+");
      console.log(`[record] ${this.callId} recording ${role} (${kinds}) → ${filePath}`);

      if (hasVideo) {
        // A video file can only begin on a keyframe: ask for one now, and
        // again in case the first request was lost.
        this.requestKeyframe(role, true);
        this.later(1_000, () => this.requestKeyframe(role, true));
        this.later(3_000, () => this.requestKeyframe(role, true));
      }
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

    const kinds = sendingKinds(sdp);
    if (this.media !== "video") kinds.delete("video");
    this.expectedKinds[role] = kinds;
    this.maybeStartRecorder(role);
    // A track that never shows up must not stop the rest being recorded.
    this.later(RECORDER_START_FALLBACK_MS, () => this.maybeStartRecorder(role, true));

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
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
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

    this.incoming.caller = [];
    this.incoming.callee = [];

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

    console.log(`[webrtc] ${this.callId} bridge closed`);
  }
}
