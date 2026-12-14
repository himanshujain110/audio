# Audio Call — Server-Side Recording SFU

1-to-1 **voice and video** calling with **server-side recording**.  
Both browsers connect to a Node.js **media bridge** (`werift`); the server forwards Opus (and VP8 on video calls) RTP in both directions and writes each side to disk (then optionally uploads to S3).

## Stack

- **Node.js** ≥ 22
- **TypeScript** + Express + Socket.io
- **werift** ≥ 0.29 (WebRTC SFU / MediaRecorder)
- **ffmpeg-static** (post-call mix → `merged.webm`)
- **@aws-sdk/client-s3** (optional production storage)

## Project layout

```
nodejs/
├── client/                 # Static web UI (no build step)
│   ├── index.html
│   ├── style.css
│   └── app.js
├── server/
│   ├── .env.example
│   ├── package.json
│   ├── tsconfig.json
│   ├── recordings/         # Local recordings (gitignored)
│   └── src/
│       ├── index.ts
│       ├── config.ts
│       ├── types/call.ts
│       └── services/
│           ├── callManager.ts
│           ├── webrtcBridge.ts
│           ├── recordingMerge.ts
│           └── storageService.ts
├── PLAN.md
└── README.md
```

## Quick start

```bash
# 1. Requirements: Node.js v22+
node -v

# 2. Install
cd server
npm install

# 3. Env (optional — defaults work for local)
copy .env.example .env          # Windows
# cp .env.example .env          # macOS / Linux

# 4. Run
npm run dev
```

Open **two browser tabs**:

- http://localhost:3000/?user=alice  
- http://localhost:3000/?user=bob  

1. Register in each tab  
2. Alice calls `bob` (**Voice call** or **Video call**) → Bob picks up (allow microphone, and camera for video; use headphones)  
3. End the call → check Recordings in the UI, or `server/recordings/{callId}/`

### Scripts

| Command | Description |
|---|---|
| `npm run dev` | Dev server with watch (`tsx`) |
| `npm run build` | Compile TypeScript → `dist/` |
| `npm start` | Run compiled server |
| `npm run typecheck` | `tsc --noEmit` |

## How it works

1. **Signaling (Socket.io)** — presence, ringing, accept/reject/timeout (30s), SDP + ICE exchange  
2. **Media bridge (werift)** — `callerPc` ↔ `calleePc`; RTP forwarded both ways  
3. **Recording** — `caller.webm` + `callee.webm` during the call; after hangup, ffmpeg mixes `merged.webm`. On video calls each side's file holds voice and picture, and `merged.webm` puts the two pictures side by side (1920×540 VP8) with both voices mixed  
4. **Storage** — `STORAGE_MODE=local` keeps files on disk; `s3` uploads and deletes temp files  

## Environment

See `server/.env.example`:

| Variable | Default | Notes |
|---|---|---|
| `PORT` | `3000` | HTTP + Socket.io |
| `STORAGE_MODE` | `local` | `local` or `s3` |
| `TRUST_PROXY` | _(off)_ | Set to the number of proxy hops (e.g. `1`) behind nginx / a load balancer, so rate limits see real client IPs |
| `SESSION_IDLE_DAYS` | `7` | Sign-in expires after this many days without use (renewed on use) |
| `SESSION_MAX_DAYS` | `30` | Sign-in never lasts longer than this, even if used every day |
| `RECORDING_URL_SECRET` | _(random per start)_ | Signs local playback URLs. Set it so links survive a restart |
| `RECORDINGS_DIR` | `./recordings` | Relative to `server/`. On Vercel defaults to `/tmp/recordings` (writable); do not use paths under `/var/task` |
| `FFMPEG_PATH` | _(ffmpeg-static)_ | Override binary path |
| `STUN_URL` | Google public STUN | |
| `TURN_URL` / `TURN_USERNAME` / `TURN_PASSWORD` | empty | Optional Coturn |
| `AWS_REGION` / `AWS_S3_BUCKET` / credentials | empty | Required when `STORAGE_MODE=s3` |

### Vercel

- `/var/task` is read-only; recordings go to `/tmp/recordings` automatically when `VERCEL` is set.
- `/tmp` is ephemeral per instance — set `STORAGE_MODE=s3` and AWS env vars in the Vercel project for durable recordings.
- Long-lived Socket.io / WebRTC SFU calls can still be limited by function max duration on Vercel.

## HTTP API

| Method | Path | Description |
|---|---|---|
| `GET` | `/` | Client UI |
| `GET` | `/health` | `{ status, onlineUsers, activeCalls, storageMode }` |
| `GET` | `/api/calls` | **Auth required**. The signed-in user's call history (last 50): every attempt with its `status` (`completed`, `missed`, `declined`, `cancelled`, `failed`, or in progress), times, the other person, and the recording's playback URL if there is one |
| `GET` | `/api/recordings` | **Auth required** (`Authorization: Bearer <token>`). The signed-in user's own calls (last 50) with playback URLs |
| `GET` | `/api/recordings/:callId/:file` | Local mode only. Plays a file via the signed URL from the list (expires after 15 min) |

Sign-in is rate limited (HTTP 429 when exceeded): 5 failed logins per account per 15 min, 20 login attempts per IP per 15 min, 5 sign-ups per IP per hour. Counters are in memory, per server process.

Recordings are private: only the two people on a call can list or play it. Who was on each call is stored in the `calls` collection. Recordings made before this was added have no such record and are not listed.

The list of who is online goes only to signed-in users, never to anonymous visitors.

### Restarts and crashes

- **Clean stop** (`SIGTERM` / `SIGINT`, e.g. a deploy or Ctrl+C): new calls are refused, live calls are ended with reason `shutdown`, and the server waits (up to 25 s) for recordings to be merged and saved before exiting.
- **On startup**: calls a crash left open are closed in history (`ringing` → `missed`, `connected` → `failed`); call folders with tracks but no `merged.webm` are merged.
- **S3 mode**: a call folder left on disk means its upload failed. It is retried on startup and every 10 minutes.

## Video calls

- **Placing**: *Video call* on Dial, the camera button next to a contact, or call back from a video call in Records. `call:initiate` takes `{ to, video: true }`; `call:ringing`, `call:incoming` and `call:accepted` carry `media: "audio" | "video"`.
- **No camera?** The call still goes ahead with voice; the camera can be turned on later from the call screen (no renegotiation: the video slot is always offered).
- **In call**: full-screen picture of the other person, self view in the corner (drag it anywhere on the call screen with mouse or touch, or move it with the arrow keys; Home puts it back. It stays on top of the controls, keeps its share of the screen through rotation, and opens in the same place next call), **Cam** (on/off) and **Flip** (front/back, shown when there are two cameras). Camera on/off is sent as `call:camera { callId, on }` so the other side shows a name instead of a black picture.
- **Smoothness**: VP8 with NACK (lost packets are resent), PLI (the bridge passes keyframe requests from a viewer, and from the recorder, to the camera) and two temporal layers (`L1T2`: half the frames are ones nothing depends on, so a lost one costs a frame, not a freeze until the next keyframe). Voice is sent at high priority, with Opus in-band error correction (`useinbandfec=1`, added to the server's answer by the client, as werift leaves codec parameters out). On a lossy line the receiver plays a little later (`jitterBufferTarget` 200–600 ms) so resent packets arrive in time; back to the default after 20 s clean. Transport-wide CC is deliberately **not** negotiated: werift stamps arrival times in the JS event loop, which made Chrome's estimator throttle video to ~100 kbps even on localhost.
- **Start bitrate**: without delay-based feedback Chrome starts video at 300 kbps and climbs a few percent a second. The client adds `x-google-start-bitrate` (70% of the measured upload, 300–1500 kbps) to the server's answer before applying it (werift's answer has no `a=fmtp` line of its own), so the picture is sharp within seconds.

## Internet requirements and network handling

**Before a video call** the client measures its connection against this server (all media flows through it): socket round trip ×3 (`net:ping`), a timed download (`GET /api/net/down`, up to 2.5 s) and upload (`POST /api/net/up`, up to 4 s). Results are reused for 45 s.

| | Needs |
|---|---|
| Video call | ≥ 150 kbps download **and** upload, response time ≤ 1 s. Slower lines start in a lighter quality step (below) |
| Voice call | the server answers within 1.5 s |

- **Caller too slow**: the video call is not placed. A sheet shows download / upload / response time and what video needs, with **Voice call instead**.
- **Callee too slow**: the test runs while it rings; the call is answered as voice (`call:accept { video: false, reason: "network" }`), the server switches the whole call to voice (`call:accepted { media: "audio", downgraded }`, saved as a voice call), and both call screens say why. **Answer with voice only** does the same by choice.
- **Offline / server unreachable**: no call is placed; the user is told.

**Video quality steps.** A smaller, lighter picture plays smoothly where a big one would freeze, so the sender moves between steps:

| Step | Picture | Max bitrate | Wants |
|---|---|---|---|
| HD | 720p, 30 fps | 2.5 Mbps | 1.2 Mbps |
| SD | 540p, 30 fps | 1.2 Mbps | 600 kbps |
| Low | 360p, 24 fps | 600 kbps | 300 kbps |
| Data saver | 240p, 15 fps | 250 kbps | 150 kbps |

The call starts at the step the measured upload carries (with 20% headroom). Trouble on either side for 4 s (loss above 4% on our upload or at the viewer, a weak uplink, or a very slow response) moves it down one step; a clean stretch (15 s, doubling up to 60 s when a step up does not hold) moves it up one. Heavy loss at the viewer cuts the bitrate at once, before the step change. Only at Data saver and still failing does video pause. Steps are applied with `scaleResolutionDownBy`, `maxFramerate` and `maxBitrate`; the indicator shows the current one ("Good connection · HD").

**During every call** each side reads WebRTC stats every 2 s (loss both ways, round trip as a median of 3, the browser's uplink estimate once it has settled and the encoder is bandwidth-limited) and shows signal bars plus one plain message about whoever has the problem ("Your internet is slow…", "Your connection is unstable…", "Bob's internet is weak…", "Connection lost. Reconnecting…", "You're offline"). A level counts as weak only after two weak samples in a row.

Each side sends its view to the other as `call:network { level, weak, recvKbps, loss, fps, videoPaused }`; the sender of video steps by it, so a viewer on a slow line gets video their line can take. When even Data saver cannot get through, video sending stops (`encodings[0].active = false`) so voice stays clear; it resumes at Data saver after the line has been healthy for 10 s (doubling each time, up to 2 min), or at once with **Try video**.

**Recordings on weak lines**: the recorder waits up to 1.5 s for resent packets (werift's default is 200 ms, after which a lost packet broke the recording until the next keyframe). The merge encodes at 1920×540 (two 960×540 tiles), 30 fps, VP8 `good` / cpu-used 4 at up to 2.5 Mbps, which takes about a quarter of the call's length after it ends.

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/net/down?bytes=N` | Random bytes (1 KB–1 MB) for the speed test |
| `POST` | `/api/net/up` | Reads and drops up to 1 MB; returns `{ bytes }` |

Both are open (so a session lookup does not skew the timing) and rate limited to 60 per IP per 10 minutes.
- **History**: each call stores `media` (`/api/calls` returns it; older calls are `audio`). Video recordings play in Records with a picture (double-click for full screen).
- **Bandwidth**: the bridge forwards and does not transcode, so each viewer gets what the other camera sends. A viewer on a much slower link than the sender may see stalls; TURN and a bitrate relay would be the next step for that.

## Call flow (short)

1. Register with a `userId`  
2. Caller: **Call** → callee hears ringtone → **Pick Up** / **Cut Call**  
3. On accept, both clients `getUserMedia` and negotiate WebRTC with the server  
4. Server bridges audio and records both tracks  
5. **End Call** → stop recorders → merge → storage finalize  

## Notes

- Prefer **headphones** to avoid acoustic echo while testing two tabs on one machine.  
- Strict NATs / mobile networks may need a self-hosted **TURN** (Coturn) via the `TURN_*` env vars.  
- Duplicate `userId` while online is rejected (`userId already online`).  
- Typecheck: `cd server && npm run typecheck` (must exit 0).
# audio
