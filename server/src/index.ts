import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import express from "express";
import { Server } from "socket.io";
import { config, SERVER_ROOT } from "./config.js";
import { connectDatabase } from "./db.js";
import { authRouter } from "./routes/auth.js";
import { ensureAuthCollections } from "./services/authService.js";
import { CallManager } from "./services/callManager.js";
import { createStorageService } from "./services/storageService.js";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  SocketData,
} from "./types/call.js";

const CLIENT_DIR = path.resolve(SERVER_ROOT, "../client");

function ensureRecordingsDir(): void {
  if (!config.recordingEnabled) return;
  fs.mkdirSync(config.recordingsDir, { recursive: true });
}

ensureRecordingsDir();

const app = express();
const httpServer = http.createServer(app);

const io = new Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>(httpServer, {
  cors: { origin: config.corsOrigins },
});

// CORS for the REST API, so a client hosted elsewhere (e.g. Vercel) can call it.
// Auth uses a bearer token in the body/socket, not cookies, so no credentials.
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    const allowed =
      config.corsOrigins === "*" || config.corsOrigins.includes(origin);
    if (allowed) {
      res.setHeader(
        "Access-Control-Allow-Origin",
        config.corsOrigins === "*" ? "*" : origin,
      );
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    }
  }
  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }
  next();
});

// Only build the storage backend (local disk / S3 client) when recording is on.
const storage = config.recordingEnabled ? createStorageService() : null;
const callManager = new CallManager(io, storage);

app.use(express.json({ limit: "16kb" }));

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    onlineUsers: callManager.getOnlineUserCount(),
    activeCalls: callManager.getActiveCallCount(),
    storageMode: config.storageMode,
    recordingEnabled: config.recordingEnabled,
    database: config.mongoDbName,
  });
});

app.use("/api/auth", authRouter);

app.get("/api/recordings", async (_req, res) => {
  if (!storage) {
    res.json({ recordings: [] });
    return;
  }
  try {
    ensureRecordingsDir();
    const recordings = await storage.listRecordings();
    res.json({ recordings });
  } catch (err) {
    console.error("[api] list recordings failed", err);
    res.status(500).json({ error: "Failed to list recordings" });
  }
});

if (config.recordingEnabled && config.storageMode === "local") {
  app.use(
    "/recordings",
    express.static(config.recordingsDir, {
      fallthrough: false,
      maxAge: "1h",
    }),
  );
}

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
} catch (err) {
  console.error("[mongo] connection failed");
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}

httpServer.listen(config.port, () => {
  console.log(`Audio call server listening on http://localhost:${config.port}`);
  console.log(`  client dir     : ${CLIENT_DIR}`);
  if (config.recordingEnabled) {
    console.log(`  recordings dir : ${config.recordingsDir}`);
    console.log(`  storage mode   : ${config.storageMode}`);
  } else {
    console.log(`  recording      : disabled (live audio only)`);
  }
  console.log(`  database       : ${config.mongoDbName}`);
});

export { app, io, httpServer, callManager, storage };
