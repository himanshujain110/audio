import express from "express";
import { AVATAR_GROUPS, parseAvatar } from "../avatars.js";
import { profileUpdateLimiter } from "../middleware/rateLimit.js";
import { requireAuth, type AuthedRequest } from "../middleware/requireAuth.js";
import { setUserAvatar } from "../services/authService.js";
import type { CallManager } from "../services/callManager.js";

export function createProfileRouter(callManager: CallManager) {
  const router = express.Router();

  /** The emoji a user can pick as their profile picture, grouped. */
  router.get("/avatars", (_req, res) => {
    res.set("Cache-Control", "public, max-age=3600");
    res.json({ groups: AVATAR_GROUPS });
  });

  /**
   * Set the signed-in user's profile picture: { avatar: "<emoji>" }, or
   * { avatar: null } for initials. Everyone online sees it right away.
   */
  router.put(
    "/avatar",
    requireAuth,
    profileUpdateLimiter,
    async (req: AuthedRequest, res) => {
      const avatar = parseAvatar(req.body?.avatar);
      if (avatar === undefined) {
        res.status(400).json({ error: "Pick one of the available emoji" });
        return;
      }
      const user = req.user!;
      try {
        await setUserAvatar(user.id, avatar);
        callManager.updateAvatar(user.id, avatar);
        res.json({ avatar });
      } catch (err) {
        console.error("[api] set avatar failed", err);
        res.status(500).json({ error: "Could not save your profile picture" });
      }
    },
  );

  return router;
}
