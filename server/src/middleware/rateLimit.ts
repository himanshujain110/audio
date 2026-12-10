import type { Request, Response } from "express";
import { ipKeyGenerator, rateLimit, type Options } from "express-rate-limit";

/**
 * Throttles for the unauthenticated auth endpoints. Each password check runs
 * scrypt, so these protect both accounts (guessing) and CPU (flooding).
 *
 * Counters live in this process's memory, which matches the single-instance
 * server today. Running several instances needs a shared store (e.g. Redis).
 */

const MINUTE = 60 * 1000;

function tooMany(_req: Request, res: Response, _next: unknown, options: Options): void {
  const retryAfterSec = Math.ceil(options.windowMs / 1000);
  res.status(options.statusCode).json({
    error: `Too many attempts. Try again in ${Math.ceil(retryAfterSec / 60)} minutes.`,
  });
}

const common = {
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: tooMany,
} as const;

function clientIp(req: Request): string {
  return ipKeyGenerator(req.ip ?? "unknown");
}

/** Same normalisation as the auth service, so case tricks share a counter. */
function emailKey(req: Request): string {
  const raw: unknown = req.body?.email;
  const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return email ? `email:${email}` : `ip:${clientIp(req)}`;
}

/** Failed sign-ins per account, from any IP: stops guessing one password. */
export const loginPerAccountLimiter = rateLimit({
  ...common,
  windowMs: 15 * MINUTE,
  limit: 5,
  skipSuccessfulRequests: true,
  keyGenerator: emailKey,
});

/** All sign-in attempts per IP: stops one source spraying many accounts. */
export const loginPerIpLimiter = rateLimit({
  ...common,
  windowMs: 15 * MINUTE,
  limit: 20,
  keyGenerator: clientIp,
});

/**
 * Password changes per signed-in user (each runs scrypt twice). Counts every
 * attempt, successful or not. Runs after requireAuth.
 */
export const changePasswordLimiter = rateLimit({
  ...common,
  windowMs: 15 * MINUTE,
  limit: 5,
  keyGenerator: (req: Request) => {
    const id = (req as Request & { user?: { id: string } }).user?.id;
    return id ? `user:${id}` : `ip:${clientIp(req)}`;
  },
});

/**
 * Profile updates per signed-in user: each one is broadcast to everyone
 * online, so cap how fast one user can trigger that. Runs after requireAuth.
 */
export const profileUpdateLimiter = rateLimit({
  ...common,
  windowMs: MINUTE,
  limit: 20,
  keyGenerator: (req: Request) => {
    const id = (req as Request & { user?: { id: string } }).user?.id;
    return id ? `user:${id}` : `ip:${clientIp(req)}`;
  },
});

/** Account creation per IP: stops mass sign-ups. */
export const registerPerIpLimiter = rateLimit({
  ...common,
  windowMs: 60 * MINUTE,
  limit: 5,
  keyGenerator: clientIp,
});
