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
const onVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);

function ensureRecordingsDir(): void {
  try {
    fs.mkdirSync(config.recordingsDir, { recursive: true });
  } catch (err) {
    console.error(
      `[storage] could not create recordings dir ${config.recordingsDir}`,
      err,
    );
  }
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

<<<<<<< HEAD
if (!onVercel) {
  httpServer.listen(config.port, () => {
    console.log(`Audio call server listening on http://localhost:${config.port}`);
    console.log(`  client dir     : ${CLIENT_DIR}`);
    console.log(`  recordings dir : ${config.recordingsDir}`);
    console.log(`  storage mode   : ${config.storageMode}`);
  });
}
=======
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
  console.log(`  recordings dir : ${config.recordingsDir}`);
  console.log(`  storage mode   : ${config.storageMode}`);
  console.log(`  database       : ${config.mongoDbName}`);
});
>>>>>>> b79962e864b197d0cef9b71deca6319277d11298

export { app, io, httpServer, callManager, storage };
export default httpServer;
