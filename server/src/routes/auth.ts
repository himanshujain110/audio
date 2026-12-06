import express from "express";
import {
  AuthError,
  loginUser,
  registerUser,
} from "../services/authService.js";

export const authRouter = express.Router();

authRouter.post("/register", async (req, res) => {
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

authRouter.post("/login", async (req, res) => {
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
