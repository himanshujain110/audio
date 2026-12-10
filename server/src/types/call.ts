/** Call lifecycle states */
export type CallState =
  | "ringing"
  | "connected"
  | "ended"
  | "rejected"
  | "timeout";

/** Role of a participant relative to a call */
export type CallRole = "caller" | "callee";

/** How a connected/ringing call terminated */
export type CallEndReason =
  | "hangup"
  | "disconnect"
  | "rejected"
  | "timeout"
  | "failed"
  | "shutdown";

/**
 * How a call attempt turned out, as call history shows it.
 * - completed: answered, then hung up or dropped
 * - missed: not answered in time (or the callee went offline while ringing)
 * - declined: the callee cut the call
 * - cancelled: the caller gave up before it was answered
 * - failed: answered, but the media connection failed
 */
export type CallOutcome =
  | "completed"
  | "missed"
  | "declined"
  | "cancelled"
  | "failed";

/** Stored call status: in progress, or how it ended */
export type CallStatus = "ringing" | "connected" | CallOutcome;

/** ICE server config shared with clients on register */
export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

/** Minimal ICE candidate shape exchanged over the wire */
export interface IceCandidateInit {
  candidate?: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}

/** Minimal bridge surface held on a CallSession (implemented by CallBridge) */
export interface CallBridgeHandle {
  handleOffer(role: CallRole, sdp: string): Promise<string>;
  addIceCandidate(
    role: CallRole,
    candidate: IceCandidateInit | null,
  ): Promise<void>;
  close(): Promise<void>;
}

/** Max trickle ICE candidates queued before remote description (DoS / leak guard) */
export const MAX_PENDING_ICE = 64;

/** How long a server PC may stay `disconnected` before the call is failed */
export const ICE_DISCONNECT_GRACE_MS = 10_000;

/** Active call session held by CallManager */
export interface CallSession {
  callId: string;
  callerId: string;
  calleeId: string;
  callerSocketId: string;
  calleeSocketId: string;
  state: CallState;
  createdAt: number;
  /** Set when the callee picks up */
  answeredAt?: number;
  /** Set on the transition that ends the call; written to call history */
  outcome?: CallOutcome;
  ringTimer?: ReturnType<typeof setTimeout>;
  /** Set once the call is accepted */
  bridge?: CallBridgeHandle | null;
}

/** Playable files for one call, as found in storage */
export interface RecordingInfo {
  callId: string;
  files: {
    name: string;
    url: string;
    size: number;
  }[];
  createdAt: number;
}

/** One entry of GET /api/recordings, from the signed-in user's point of view */
export interface CallRecordingItem {
  callId: string;
  role: CallRole;
  /** The other participant's display name */
  peerName: string;
  startedAt: number;
  endedAt: number | null;
  files: RecordingInfo["files"];
}

/** One entry of GET /api/calls: every call attempt, with its recording if any */
export interface CallHistoryItem {
  callId: string;
  role: CallRole;
  /** The other participant, for "call back" */
  peerId: string;
  peerName: string;
  /** The other participant's current emoji profile picture, if any */
  peerAvatar: string | null;
  status: CallStatus;
  /** When the call started ringing (answer time for calls saved before history existed) */
  startedAt: number;
  answeredAt: number | null;
  endedAt: number | null;
  /** Empty when there is no recording */
  files: RecordingInfo["files"];
}

// ---------------------------------------------------------------------------
// Client → Server payloads
// ---------------------------------------------------------------------------

export interface UserRegisterPayload {
  token: string;
}

export interface CallInitiatePayload {
  to: string;
}

export interface CallAcceptPayload {
  callId: string;
}

export interface CallRejectPayload {
  callId: string;
}

export interface CallEndPayload {
  callId: string;
}

export interface WebrtcOfferPayload {
  callId: string;
  sdp: string;
}

export interface WebrtcIceCandidatePayload {
  callId: string;
  candidate: IceCandidateInit | null;
}

// ---------------------------------------------------------------------------
// Server → Client payloads
// ---------------------------------------------------------------------------

export interface UserRegisteredPayload {
  userId: string;
  name: string;
  email: string;
  avatar: string | null;
  iceServers: IceServerConfig[];
}

export interface UserErrorPayload {
  message: string;
}

/** Presence entry broadcast to every signed-in user: keep it free of contact details */
export interface OnlineUserInfo {
  userId: string;
  name: string;
  avatar: string | null;
  /** True when the user is ringing or in a connected call */
  busy: boolean;
}

export interface UsersOnlinePayload {
  users: OnlineUserInfo[];
}

export interface CallRingingPayload {
  callId: string;
  to: string;
  toAvatar: string | null;
}

export interface CallIncomingPayload {
  callId: string;
  from: string;
  fromAvatar: string | null;
}

export interface CallBusyPayload {
  to: string;
}

export interface CallUnavailablePayload {
  to: string;
}

export interface CallAcceptedPayload {
  callId: string;
}

export interface CallRejectedPayload {
  callId: string;
  by: string;
}

export interface CallTimeoutPayload {
  callId: string;
}

export interface CallEndedPayload {
  callId: string;
  reason: CallEndReason;
}

export interface WebrtcAnswerPayload {
  callId: string;
  sdp: string;
}

export interface WebrtcIceCandidateServerPayload {
  callId: string;
  candidate: IceCandidateInit;
}

// ---------------------------------------------------------------------------
// Socket.io typed event maps
// ---------------------------------------------------------------------------

/** Events the client emits to the server */
export interface ClientToServerEvents {
  "user:register": (payload: UserRegisterPayload) => void;
  "user:logout": () => void;
  "call:initiate": (payload: CallInitiatePayload) => void;
  "call:accept": (payload: CallAcceptPayload) => void;
  "call:reject": (payload: CallRejectPayload) => void;
  "call:end": (payload: CallEndPayload) => void;
  "webrtc:offer": (payload: WebrtcOfferPayload) => void;
  "webrtc:ice-candidate": (payload: WebrtcIceCandidatePayload) => void;
}

/** Events the server emits to the client */
export interface ServerToClientEvents {
  "user:registered": (payload: UserRegisteredPayload) => void;
  "user:error": (payload: UserErrorPayload) => void;
  "users:online": (payload: UsersOnlinePayload) => void;
  "call:ringing": (payload: CallRingingPayload) => void;
  "call:incoming": (payload: CallIncomingPayload) => void;
  "call:busy": (payload: CallBusyPayload) => void;
  "call:unavailable": (payload: CallUnavailablePayload) => void;
  "call:accepted": (payload: CallAcceptedPayload) => void;
  "call:rejected": (payload: CallRejectedPayload) => void;
  "call:timeout": (payload: CallTimeoutPayload) => void;
  "call:ended": (payload: CallEndedPayload) => void;
  "webrtc:answer": (payload: WebrtcAnswerPayload) => void;
  "webrtc:ice-candidate": (payload: WebrtcIceCandidateServerPayload) => void;
}

/** Per-socket data attached after a signed-in user comes online */
export interface SocketData {
  userId?: string;
  name?: string;
  email?: string;
  token?: string;
}
