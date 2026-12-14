import express from "express";
import { requireAuth, type AuthedRequest } from "../middleware/requireAuth.js";
import { getAvatars } from "../services/authService.js";
import { listCallsForUser } from "../services/callRecords.js";
import type { StorageService } from "../services/storageService.js";
import type { CallHistoryItem } from "../types/call.js";

/** How many of the user's most recent calls the history returns. */
const HISTORY_LIMIT = 50;

export function createCallsRouter(storage: StorageService) {
  const router = express.Router();

  /**
   * The signed-in user's call history: every attempt (answered, missed,
   * declined, cancelled, failed), newest first, with the recording's
   * playback URL where one exists.
   */
  router.get("/", requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    try {
      const calls = await listCallsForUser(user.id, HISTORY_LIMIT);
      const avatars = await getAvatars(
        calls.map((call) => (call.callerId === user.id ? call.calleeId : call.callerId)),
      ).catch((err: unknown) => {
        // Pictures are decoration: history still loads without them.
        console.warn("[api] avatar lookup failed", err);
        return new Map<string, string>();
      });
      const items = await Promise.all(
        calls.map(async (call): Promise<CallHistoryItem> => {
          const isCaller = call.callerId === user.id;
          // Only finished, answered calls can have a recording to look up.
          const finished = call.status !== "ringing" && call.status !== "connected";
          const recording =
            call.answeredAt && finished
              ? await storage.getRecording(call.callId).catch((err: unknown) => {
                  console.warn(`[api] recording lookup failed ${call.callId}`, err);
                  return null;
                })
              : null;
          return {
            callId: call.callId,
            role: isCaller ? "caller" : "callee",
            peerId: isCaller ? call.calleeId : call.callerId,
            peerName: isCaller ? call.calleeName : call.callerName,
            peerAvatar: avatars.get(isCaller ? call.calleeId : call.callerId) ?? null,
            status: call.status,
            media: call.media ?? "audio",
            startedAt: call.startedAt.getTime(),
            answeredAt: call.answeredAt ? call.answeredAt.getTime() : null,
            endedAt: call.endedAt ? call.endedAt.getTime() : null,
            files: recording?.files ?? [],
          };
        }),
      );
      res.set("Cache-Control", "private, no-store");
      res.json({ calls: items });
    } catch (err) {
      console.error("[api] list calls failed", err);
      res.status(500).json({ error: "Failed to load call history" });
    }
  });

  return router;
}
