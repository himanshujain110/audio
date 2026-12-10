# Audio Call — Server-Side Recording SFU

1-to-1 full-duplex audio calling with **server-side recording**.  
Both browsers connect to a Node.js **media bridge** (`werift`); the server forwards Opus RTP in both directions and writes each side to disk (then optionally uploads to S3).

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
2. Alice calls `bob` → Bob picks up (allow microphone; use headphones)  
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
3. **Recording** — `caller.webm` + `callee.webm` during the call; after hangup, ffmpeg mixes `merged.webm`  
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
