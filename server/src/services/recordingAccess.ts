import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { config } from "../config.js";

/**
 * Short-lived signed URLs for local recordings. `<audio src>` cannot send an
 * Authorization header, so the authenticated list endpoint hands out URLs
 * that carry their own proof of access (same idea as S3 pre-signed URLs).
 */

export const RECORDING_URL_TTL_MS = 15 * 60 * 1000;

/** Without a configured secret, URLs stop working on restart; the client just re-lists. */
const secret = config.recordingUrlSecret ?? randomBytes(32).toString("hex");

const CALL_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILE_RE = /^merged\.(webm|ogg|opus|wav|mp3)$/i;

export function isValidCallId(callId: string): boolean {
  return CALL_ID_RE.test(callId);
}

export function isPlayableFileName(fileName: string): boolean {
  return FILE_RE.test(fileName);
}

function signature(callId: string, fileName: string, expires: number): string {
  return createHmac("sha256", secret)
    .update(`${callId}/${fileName}/${expires}`)
    .digest("hex");
}

export function signedRecordingUrl(callId: string, fileName: string): string {
  const expires = Date.now() + RECORDING_URL_TTL_MS;
  const sig = signature(callId, fileName, expires);
  return (
    `/api/recordings/${encodeURIComponent(callId)}/${encodeURIComponent(fileName)}` +
    `?expires=${expires}&sig=${sig}`
  );
}

export function verifyRecordingUrl(
  callId: string,
  fileName: string,
  expiresRaw: unknown,
  sigRaw: unknown,
): boolean {
  if (typeof expiresRaw !== "string" || typeof sigRaw !== "string") return false;
  const expires = Number(expiresRaw);
  if (!Number.isSafeInteger(expires) || expires < Date.now()) return false;

  const expected = Buffer.from(signature(callId, fileName, expires), "hex");
  const given = Buffer.from(sigRaw, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
