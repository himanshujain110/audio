import express from "express";
import { requireAuth, type AuthedRequest } from "../middleware/requireAuth.js";
import {
  changePasswordLimiter,
  loginPerAccountLimiter,
  loginPerIpLimiter,
  registerPerIpLimiter,
} from "../middleware/rateLimit.js";
import {
  AuthError,
  changePassword,
  loginUser,
  registerUser,
} from "../services/authService.js";

export const authRouter = express.Router();

authRouter.post("/register", registerPerIpLimiter, async (req, res) => {
  try {
    const result = await registerUser(req.body ?? {});
    res.status(201).json(result);
  } catch (err) {
    if (err instanceof AuthError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    console.error("[auth] register failed", err);
    res.status(500).json({ error: "Could not create account" });
  }
});

authRouter.post("/login", loginPerIpLimiter, loginPerAccountLimiter, async (req, res) => {
  try {
    const result = await loginUser(req.body ?? {});
    res.json(result);
  } catch (err) {
    if (err instanceof AuthError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    console.error("[auth] login failed", err);
    res.status(500).json({ error: "Could not sign in" });
  }
});

authRouter.post(
  "/password",
  requireAuth,
  changePasswordLimiter,
  async (req: AuthedRequest, res) => {
    try {
      const result = await changePassword(
        req.user!.id,
        req.sessionToken!,
        req.body ?? {},
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      if (err instanceof AuthError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error("[auth] password change failed", err);
      res.status(500).json({ error: "Could not change password" });
    }
  },
);
