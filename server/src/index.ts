import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import express from "express";
import { Server } from "socket.io";
import { config, SERVER_ROOT } from "./config.js";
import { closeDatabase, connectDatabase } from "./db.js";
import { authRouter } from "./routes/auth.js";
import { createCallsRouter } from "./routes/calls.js";
import { createProfileRouter } from "./routes/profile.js";
import { createRecordingsRouter } from "./routes/recordings.js";
import { ensureAuthCollections } from "./services/authService.js";
import { ensureCallCollections } from "./services/callRecords.js";
import { createNetworkRouter } from "./routes/network.js";
import { CallManager } from "./services/callManager.js";
import { createStorageService } from "./services/storageService.js";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  SocketData,
} from "./types/call.js";

const CLIENT_DIR = path.resolve(SERVER_ROOT, "../client");

function ensureRecordingsDir(): void {
  fs.mkdirSync(config.recordingsDir, { recursive: true });
}

ensureRecordingsDir();

const app = express();
// Rate limits key on req.ip; behind a proxy it must be the real client.
app.set("trust proxy", config.trustProxy);
const httpServer = http.createServer(app);

const io = new Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>(httpServer, {
  cors: { origin: "*" },
});

const storage = createStorageService();
const callManager = new CallManager(io, storage);

app.use(express.json({ limit: "16kb" }));

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    onlineUsers: callManager.getOnlineUserCount(),
    activeCalls: callManager.getActiveCallCount(),
    storageMode: config.storageMode,
    database: config.mongoDbName,
  });
});

app.use("/api/auth", authRouter);
// Speed test before video calls (not JSON: it reads raw bytes itself).
app.use("/api/net", createNetworkRouter());
app.use("/api/calls", createCallsRouter(storage));
app.use("/api/profile", createProfileRouter(callManager));

// Recordings are private: listed only to call participants, played through
// signed expiring URLs. Never serve config.recordingsDir statically.
app.use("/api/recordings", createRecordingsRouter(storage));

app.use(express.static(CLIENT_DIR));

app.get("/{*splat}", (_req, res) => {
  res.sendFile(path.join(CLIENT_DIR, "index.html"));
});

io.on("connection", (socket) => {
  console.log(`[socket] connected ${socket.id}`);
  callManager.attach(socket);
});

try {
  await connectDatabase();
  await ensureAuthCollections();
  await ensureCallCollections();
} catch (err) {
  console.error("[mongo] connection failed");
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}

/** In S3 mode, how often to retry uploads that failed after a call. */
const UPLOAD_RETRY_MS = 10 * 60 * 1000;

async function recoverRecordings(): Promise<void> {
  try {
    await storage.recoverPending((callId) => callManager.isCallActive(callId));
  } catch (err) {
    console.error("[storage] recovery failed", err);
  }
}

// Before any call starts: finish folders a crash or failed upload left behind.
await recoverRecordings();
const retryTimer =
  config.storageMode === "s3"
    ? setInterval(() => void recoverRecordings(), UPLOAD_RETRY_MS)
    : undefined;
retryTimer?.unref();

/** Upper bound on waiting for recordings to finalize before exiting anyway. */
const SHUTDOWN_TIMEOUT_MS = 25_000;
let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] ${signal}: ending calls and saving recordings…`);

  const force = setTimeout(() => {
    console.error("[server] shutdown timed out, exiting");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  force.unref();

  if (retryTimer) clearInterval(retryTimer);
  try {
    await callManager.shutdown();
  } catch (err) {
    console.error("[server] ending calls failed", err);
  }
  // Closes every socket and the HTTP server.
  await new Promise<void>((resolve) => {
    void io.close(() => resolve());
  });
  await closeDatabase().catch(() => undefined);
  console.log("[server] stopped");
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

httpServer.listen(config.port, () => {
  console.log(`Audio call server listening on http://localhost:${config.port}`);
  console.log(`  client dir     : ${CLIENT_DIR}`);
  console.log(`  recordings dir : ${config.recordingsDir}`);
  console.log(`  storage mode   : ${config.storageMode}`);
  console.log(`  database       : ${config.mongoDbName}`);
});

export { app, io, httpServer, callManager, storage };
