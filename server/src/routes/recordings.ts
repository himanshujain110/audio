import express from "express";
import { config } from "../config.js";
import { requireAuth, type AuthedRequest } from "../middleware/requireAuth.js";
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

export function createRecordingsRouter(storage: StorageService) {
  const router = express.Router();

  /** Recordings of calls the signed-in user took part in. */
  router.get("/", requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    try {
      const calls = await listCallsForUser(user.id, LIST_LIMIT, {
        answeredOnly: true,
      });
      const items = await Promise.all(
        calls.map(async (call): Promise<CallRecordingItem | null> => {
          const recording = await storage.getRecording(call.callId);
          if (!recording) return null;
          const isCaller = call.callerId === user.id;
          return {
            callId: call.callId,
            role: isCaller ? "caller" : "callee",
            peerName: isCaller ? call.calleeName : call.callerName,
            // Recording starts on answer, not when ringing began.
            startedAt: (call.answeredAt ?? call.startedAt).getTime(),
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
