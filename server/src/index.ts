import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import express from "express";
import { Server } from "socket.io";
import { config, SERVER_ROOT } from "./config.js";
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

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    onlineUsers: callManager.getOnlineUserCount(),
    activeCalls: callManager.getActiveCallCount(),
    storageMode: config.storageMode,
  });
});

app.get("/api/recordings", async (_req, res) => {
  try {
    ensureRecordingsDir();
    const recordings = await storage.listRecordings();
    res.json({ recordings });
  } catch (err) {
    console.error("[api] list recordings failed", err);
    res.status(500).json({ error: "Failed to list recordings" });
  }
});

if (config.storageMode === "local") {
  app.use("/recordings", (_req, res, next) => {
    try {
      ensureRecordingsDir();
    } catch (err) {
      console.error("[api] failed to create recordings dir", err);
      res.status(500).json({ error: "Recordings directory unavailable" });
      return;
    }
    next();
  });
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

httpServer.listen(config.port, () => {
  console.log(`Audio call server listening on http://localhost:${config.port}`);
  console.log(`  client dir     : ${CLIENT_DIR}`);
  console.log(`  recordings dir : ${config.recordingsDir}`);
  console.log(`  storage mode   : ${config.storageMode}`);
});

export { app, io, httpServer, callManager, storage };
