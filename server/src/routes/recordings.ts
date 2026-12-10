import express, { type NextFunction, type Request, type Response } from "express";
import { config } from "../config.js";
import { getUserByToken, type PublicUser } from "../services/authService.js";
import { listCallsForUser } from "../services/callRecords.js";
import {
  isPlayableFileName,
  isValidCallId,
  verifyRecordingUrl,
} from "../services/recordingAccess.js";
import type { StorageService } from "../services/storageService.js";
import type { CallRecordingItem } from "../types/call.js";

/** How many of the user's most recent calls the list returns. */
const LIST_LIMIT = 50;

type AuthedRequest = Request & { user?: PublicUser };

function bearerToken(req: Request): string | null {
  const header = req.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match?.[1] ?? null;
}

async function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const token = bearerToken(req);
  if (!token) {
    res.status(401).json({ error: "Sign in required" });
    return;
  }
  try {
    const user = await getUserByToken(token);
    if (!user) {
      res.status(401).json({ error: "Session expired. Sign in again." });
      return;
    }
    req.user = user;
    next();
  } catch (err) {
    console.error("[api] session lookup failed", err);
    res.status(500).json({ error: "Could not verify session" });
  }
}

export function createRecordingsRouter(storage: StorageService) {
  const router = express.Router();

  /** Recordings of calls the signed-in user took part in. */
  router.get("/", requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    try {
      const calls = await listCallsForUser(user.id, LIST_LIMIT);
      const items = await Promise.all(
        calls.map(async (call): Promise<CallRecordingItem | null> => {
          const recording = await storage.getRecording(call.callId);
          if (!recording) return null;
          const isCaller = call.callerId === user.id;
          return {
            callId: call.callId,
            role: isCaller ? "caller" : "callee",
            peerName: isCaller ? call.calleeName : call.callerName,
            startedAt: call.startedAt.getTime(),
            endedAt: call.endedAt ? call.endedAt.getTime() : null,
            files: recording.files,
          };
        }),
      );
      res.set("Cache-Control", "private, no-store");
      res.json({ recordings: items.filter((i) => i !== null) });
    } catch (err) {
      console.error("[api] list recordings failed", err);
      res.status(500).json({ error: "Failed to list recordings" });
    }
  });

  /** Local-mode playback through a signed, expiring URL from the list above. */
  router.get("/:callId/:file", (req, res) => {
    const { callId, file } = req.params;
    if (
      config.storageMode !== "local" ||
      !isValidCallId(callId) ||
      !isPlayableFileName(file) ||
      !verifyRecordingUrl(callId, file, req.query.expires, req.query.sig)
    ) {
      res.status(404).json({ error: "Not found" });
      return;
    }

    res.set("Cache-Control", "private, no-store");
    res.sendFile(
      `${callId}/${file}`,
      { root: config.recordingsDir, dotfiles: "deny" },
      (err) => {
        if (err && !res.headersSent) {
          res.status(404).json({ error: "Not found" });
        }
      },
    );
  });

  return router;
}
