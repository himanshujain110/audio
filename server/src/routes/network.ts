import { randomBytes } from "node:crypto";
import express from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";

/**
 * A small speed test against this server, which is where call media flows:
 * the client times a download and an upload before a video call, to tell
 * whether its connection can carry one.
 *
 * Open (no sign-in) so the timing is not skewed by a session lookup, and
 * rate limited per IP so it cannot be used to soak up bandwidth.
 */

/** Largest test in either direction. */
export const NET_TEST_MAX_BYTES = 1024 * 1024;

/** Random, so no proxy or compression can make the link look faster than it is. */
const PAYLOAD = randomBytes(NET_TEST_MAX_BYTES);

const limiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(req.ip ?? "unknown"),
  message: { error: "Too many speed tests. Try again in a few minutes." },
});

export function createNetworkRouter() {
  const router = express.Router();
  router.use(limiter);

  router.get("/down", (req, res) => {
    const asked = Number(req.query.bytes);
    const bytes = Number.isSafeInteger(asked)
      ? Math.min(Math.max(asked, 1024), NET_TEST_MAX_BYTES)
      : 256 * 1024;
    res.set({
      "Content-Type": "application/octet-stream",
      "Content-Length": String(bytes),
      "Cache-Control": "no-store",
    });
    res.end(PAYLOAD.subarray(0, bytes));
  });

  /** Reads and drops the body; reports how much arrived. */
  router.post("/up", (req, res) => {
    let bytes = 0;
    let tooBig = false;
    req.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > NET_TEST_MAX_BYTES && !tooBig) {
        tooBig = true;
        res.status(413).json({ error: "Too large" });
        req.destroy();
      }
    });
    req.on("end", () => {
      if (tooBig) return;
      res.set("Cache-Control", "no-store");
      res.json({ bytes });
    });
  });

  return router;
}
