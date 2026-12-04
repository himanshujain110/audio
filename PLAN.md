# Audio Call + Server-Side Recording — Implementation Plan

1-to-1 full-duplex audio calling with server-side recording.
Stack: **Node.js (v22+)**, **TypeScript**, **Express**, **Socket.io**, **werift**, **@aws-sdk/client-s3**.

The server acts as a **media bridge (SFU)**: each user connects to the server over WebRTC (not peer-to-peer), the server forwards Opus RTP packets between them, and records each user's incoming track to disk.

---

## 1. Architecture

```
 Browser A (caller)                    Node.js Server                     Browser B (callee)
 ┌──────────────┐   socket.io   ┌──────────────────────────┐  socket.io   ┌──────────────┐
 │ UI + app.js  │◄─────────────►│ CallManager (signaling)  │◄────────────►│ UI + app.js  │
 │              │               │                          │              │              │
 │ RTCPeerConn  │◄── WebRTC ───►│ callerPc ◄──RTP fwd──► calleePc │◄─ WebRTC ─►│ RTCPeerConn  │
 └──────────────┘               │     │                 │  │              └──────────────┘
                                │     ▼                 ▼  │
                                │ caller.webm      callee.webm
                                │     └──► StorageService ──► local disk / AWS S3
                                └──────────────────────────┘
```

| Component | Responsibility |
|---|---|
| `CallManager` | Online users (`userId -> socketId`), call state machine, 30s ring timeout, cleanup |
| `CallBridge` (`webrtcBridge.ts`) | Two werift `RTCPeerConnection`s per call, RTP forwarding, recording |
| `StorageService` | `local` mode keeps files; `s3` mode uploads and deletes temp files |
| NAT traversal | Google STUN by default; optional TURN (Coturn) via env vars |

---

## 2. Project Structure

```
nodejs/
├── PLAN.md
├── README.md
├── server/
│   ├── package.json
│   ├── tsconfig.json
│   ├── .env.example
│   └── src/
│       ├── index.ts                 # Express + Socket.io, static client, /health, /api/recordings
│       ├── config.ts                # Reads & validates env vars
│       ├── types/call.ts            # Call states, session, signaling event payloads
│       └── services/
│           ├── callManager.ts       # Presence + call state machine + socket handlers
│           ├── webrtcBridge.ts      # CallBridge class (werift)
│           └── storageService.ts    # Local / S3 adapter
└── client/
    ├── index.html                   # UI
    ├── style.css
    └── app.js                       # Socket.io + browser WebRTC logic
```

---

## 3. Dependencies

**Runtime:** `express`, `socket.io`, `werift`, `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `ffmpeg-static`, `dotenv`
**Dev:** `typescript`, `tsx` (dev runner with watch), `@types/node`, `@types/express`

**Scripts:**
- `npm run dev` → `tsx watch src/index.ts`
- `npm run build` → `tsc`
- `npm start` → `node dist/index.js`
- `npm run typecheck` → `tsc --noEmit`

---

## 4. Environment Variables (`.env.example`)

```
PORT=3000
STORAGE_MODE=local            # local | s3
RECORDINGS_DIR=./recordings
FFMPEG_PATH=                  # optional, defaults to ffmpeg-static binary
STUN_URL=stun:stun.l.google.com:19302
TURN_URL=                     # optional, e.g. turn:your-coturn:3478
TURN_USERNAME=
TURN_PASSWORD=
AWS_REGION=
AWS_S3_BUCKET=
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
```

ICE servers are sent to the client on register so client and server use the same STUN/TURN config.

---

## 5. Signaling Events (Socket.io)

### Client → Server
| Event | Payload | Purpose |
|---|---|---|
| `user:register` | `{ userId }` | Go online |
| `call:initiate` | `{ to }` | Start ringing callee |
| `call:accept` | `{ callId }` | Callee picks up |
| `call:reject` | `{ callId }` | Callee cuts / caller cancels before pickup |
| `call:end` | `{ callId }` | Hang up an active call |
| `webrtc:offer` | `{ callId, sdp }` | Client SDP offer |
| `webrtc:ice-candidate` | `{ callId, candidate }` | Trickle ICE |

### Server → Client
| Event | Payload | Purpose |
|---|---|---|
| `user:registered` | `{ userId, iceServers }` | Registration ok |
| `user:error` | `{ message }` | e.g. userId already taken |
| `call:ringing` | `{ callId, to }` | Caller: callee is being rung |
| `call:incoming` | `{ callId, from }` | Callee: show banner + ringtone |
| `call:busy` / `call:unavailable` | `{ to }` | Callee in a call / offline |
| `call:accepted` | `{ callId }` | Both: start WebRTC |
| `call:rejected` | `{ callId, by }` | Other side cut/cancelled |
| `call:timeout` | `{ callId }` | No answer in 30s |
| `call:ended` | `{ callId, reason }` | Hangup / disconnect |
| `webrtc:answer` | `{ callId, sdp }` | Server SDP answer |
| `webrtc:ice-candidate` | `{ callId, candidate }` | Server ICE candidates |

All payloads are validated server-side (user must be part of the call, call must be in the right state).

---

## 6. Call State Machine

```
           initiate                 accept
  (none) ──────────► RINGING ──────────────► CONNECTED ──── end / disconnect ───► ENDED
                        │                                                        ▲
                        ├── reject / cancel ──► REJECTED ────────────────────────┤
                        ├── 30s no answer ───► TIMEOUT ──────────────────────────┤
                        └── disconnect ──────────────────────────────────────────┘
```

Rules:
- A user can be in **only one** call at a time (`busy` otherwise).
- Caller cannot call themselves or an offline user.
- Ring timer is cleared on accept/reject/disconnect.
- Every terminal state runs **one** shared `cleanupCall(callId)` (idempotent) that clears timers, closes the bridge, finalizes storage, and removes the session from maps.

---

## 7. Call Flow

1. **Register:** client emits `user:register` → server stores `userId -> socketId`.
2. **Ring:** `call:initiate` → server creates `callId` (`crypto.randomUUID()`), sets state `RINGING`, emits `call:incoming` to callee and `call:ringing` to caller, starts 30s timer.
3. **Reject / Cancel / Timeout:** notify other party, run cleanup.
4. **Accept:** state → `CONNECTED`, server creates `CallBridge` (both PCs), emits `call:accepted` to both.
5. **Handshake (per user, independently):**
   - Client: `getUserMedia({ audio: { echoCancellation, noiseSuppression, autoGainControl } })` → add track → create offer → `webrtc:offer`.
   - Server: `setRemoteDescription(offer)` → flush queued ICE → `createAnswer` → `setLocalDescription` → `webrtc:answer`.
   - Trickle ICE both ways.
6. **Bridge + Record:** on `ontrack` of each server PC → forward RTP to the other PC's sender + start recorder.
7. **End:** `call:end` or socket `disconnect` → stop recorders → close PCs → notify other user → merge tracks with ffmpeg → `storageService.saveCallRecordings(callId)`.

---

## 8. WebRTC Bridge Design (`CallBridge`)

```ts
class CallBridge {
  constructor(callId, iceServers, onIceCandidate)
  handleOffer(role: 'caller' | 'callee', sdp): Promise<sdp>   // returns answer
  addIceCandidate(role, candidate)                            // queued until remote desc set
  close(): Promise<void>                                      // stops recorders, closes PCs
}
```

Key details:
- Each server PC is created with one `sendrecv` audio transceiver, Opus codec only (`48000Hz, 2 channels`).
- **RTP forwarding:** `track.onReceiveRtp.subscribe(rtp => otherTransceiver.sender.sendRtp(rtp))`.
  - Rewrite `payloadType` to the target PC's negotiated Opus payload type (browsers may negotiate different PTs).
  - Forward only once the target PC is connected; drop packets before that (audio, no buffering needed → lowest latency).
- **ICE candidate queue:** per PC, candidates arriving before `setRemoteDescription` completes are stored and applied afterward. The client does the same.
- **Cleanup:** unsubscribe all werift event subscriptions, stop recorders, `pc.close()` on both. `close()` is safe to call multiple times.

---

## 9. Recording

- Use werift's `MediaRecorder` (from `werift/nonstandard`) — one per incoming track:
  - `./recordings/{callId}/caller.webm`
  - `./recordings/{callId}/callee.webm`
- Recorder stopped **before** PC close so the file finalizes cleanly.

- **Merged file:** after both recorders stop, ffmpeg mixes the two tracks into `./recordings/{callId}/merged.webm`:
  `ffmpeg -i caller.webm -i callee.webm -filter_complex amix=inputs=2:duration=longest -c:a libopus merged.webm`
  - ffmpeg binary comes from the `ffmpeg-static` npm package (no system install); `FFMPEG_PATH` env var can override it.
  - If only one side produced audio, that file is copied as `merged.webm`. If ffmpeg fails, the separate files are still kept and the error is logged.
  - Merge runs after the call ends, so it never affects live call latency.

> **Format (decided):** `.webm` (Opus) — werift's native output, plays in all modern browsers. The exact werift version/API will be confirmed at install time.

---

## 10. Storage Service

```ts
interface StorageService {
  saveCallRecordings(callId: string): Promise<void>
  listRecordings(): Promise<RecordingInfo[]>   // for GET /api/recordings
}
```

- **LocalStorageService:** files already in `RECORDINGS_DIR/{callId}/`; nothing to move. Lists by reading the directory.
- **S3StorageService:** uploads each file to `s3://{bucket}/recordings/{callId}/{file}`, deletes the local folder after successful upload. On upload failure, keeps local files and logs the error (no data loss). Listing uses `ListObjectsV2`, playback via pre-signed URLs (`@aws-sdk/s3-request-presigner`).
- Factory picks implementation from `STORAGE_MODE`.

---

## 11. HTTP Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/` | Serves `client/` static files |
| GET | `/health` | `{ status: 'ok', activeCalls, onlineUsers }` |
| GET | `/api/recordings` | List calls with file URLs |
| GET | `/recordings/*` | Static serving of local recordings (local mode only) |

---

## 12. Client UI (`client/`)

Plain HTML/CSS/JS (no build step), Socket.io client served by the server.

Sections:
1. **Login:** userId input + Register.
2. **Dialer:** target userId + Call button; status line (Ringing… / Busy / Unavailable / Timeout).
3. **Incoming call banner:** caller name, **Pick Up**, **Cut Call**, Web Audio API synthesized ringtone (oscillator, stopped on any state change).
4. **In-call panel:** call timer, Mute toggle, **End Call**; remote audio via hidden `<audio autoplay>`.
5. **Recordings list:** fetched from `/api/recordings`, `<audio controls>` per file.

Client cleanup on end: stop mic tracks, close `RTCPeerConnection`, stop ringtone, reset UI.

---

## 13. Edge Cases Covered

- Duplicate `userId` registration → new login rejected with `user:error` ("userId already online").
- Callee offline / busy / self-call.
- Caller cancels during ringing.
- 30s timeout.
- Either user disconnects (tab close, network drop) during ringing or call.
- Microphone permission denied → client ends call with a clear message.
- ICE candidates arriving before SDP (queued on both sides).
- Server PC ICE state `failed` / `disconnected` for too long → end call.
- Cleanup is idempotent (end + disconnect at the same time won't double-close).

---

## 14. Implementation Order

1. ~~Scaffold `server/` (package.json, tsconfig, env, scripts) and install deps.~~ ✅ Done
2. ~~`types/call.ts` + `config.ts`.~~ ✅ Done
3. ~~`index.ts`: Express + Socket.io + static client + `/health`.~~ ✅ Done
4. ~~`callManager.ts`: presence + ringing/accept/reject/timeout/busy (test with UI, no audio yet).~~ ✅ Done
5. ~~Client UI: register, call, incoming banner, ringtone.~~ ✅ Done
6. ~~`webrtcBridge.ts`: PCs, offer/answer, ICE queue, RTP forwarding → verify live audio between two tabs.~~ ✅ Done
7. ~~Recording with werift `MediaRecorder` + ffmpeg merge into `merged.webm`.~~ ✅ Done
8. ~~`storageService.ts` (local first, then S3) + `/api/recordings` + recordings list in UI.~~ ✅ Done
9. ~~Edge cases + cleanup review.~~ ✅ Done
10. ~~`README.md` + `npm run typecheck` with zero errors.~~ ✅ Done

---

## 15. Verification

1. ~~`cd server && npm install && npm run dev`~~ ✅
2. ~~Open `http://localhost:3000` in two tabs → register `alice` and `bob`.~~ ✅ (UI + socket)
3. ~~Alice calls Bob → Bob sees banner + ringtone → Pick Up.~~ ✅ (signaling; real browser call also confirmed in server logs)
4. ~~Speak in both tabs → both hear each other.~~ ✅ (prior live call: ICE `connected`, recordings with audio bytes)
5. ~~End Call → `caller.webm` / `callee.webm` / `merged.webm` + UI list.~~ ✅
6. ~~reject, cancel, timeout, busy, disconnect mid-call/ring.~~ ✅ (`scripts/verify-step15.mjs` — 12/12 PASS)

Re-run automated suite: `cd server && node scripts/verify-step15.mjs`

---

## 16. Decisions

1. **Recording format:** `.webm` (Opus).
2. **Duplicate userId:** reject the new login.
3. **Merged recording:** yes — `merged.webm` alongside `caller.webm` and `callee.webm`, created with ffmpeg after the call.
