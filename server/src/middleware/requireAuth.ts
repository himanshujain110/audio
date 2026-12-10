import type { NextFunction, Request, Response } from "express";
import { getUserByToken, type PublicUser } from "../services/authService.js";

export type AuthedRequest = Request & { user?: PublicUser; sessionToken?: string };

function bearerToken(req: Request): string | null {
  const header = req.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match?.[1] ?? null;
}

/** Rejects the request with 401 unless it carries a live session token. */
export async function requireAuth(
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
    req.sessionToken = token;
    next();
  } catch (err) {
    console.error("[api] session lookup failed", err);
    res.status(500).json({ error: "Could not verify session" });
  }
}
