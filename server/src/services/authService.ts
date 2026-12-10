import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { MongoServerError, ObjectId } from "mongodb";
import { config } from "../config.js";
import { getDb } from "../db.js";

const scryptAsync = promisify(scrypt);
const SCRYPT_KEYLEN = 32;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  /** Emoji profile picture, or null to show initials */
  avatar: string | null;
}

interface UserDoc {
  _id: ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  createdAt: Date;
  passwordChangedAt?: Date;
  avatar?: string | null;
}

interface SessionDoc {
  token: string;
  userId: ObjectId;
  createdAt: Date;
  /** Sliding expiry, capped at createdAt + max TTL. A TTL index deletes the doc. */
  expiresAt: Date;
}

/** Renew a session's expiry at most this often, so lookups rarely write. */
const SESSION_RENEW_INTERVAL_MS = 24 * 60 * 60 * 1000;

function sessionExpiry(createdAt: Date, now: number): Date {
  return new Date(
    Math.min(
      now + config.sessionIdleTtlMs,
      createdAt.getTime() + config.sessionMaxTtlMs,
    ),
  );
}

export class AuthError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "AuthError";
  }
}

function usersCollection() {
  return getDb().collection<UserDoc>("users");
}

function sessionsCollection() {
  return getDb().collection<SessionDoc>("sessions");
}

function toPublic(user: UserDoc): PublicUser {
  return {
    id: user._id.toHexString(),
    name: user.name,
    email: user.email,
    avatar: user.avatar ?? null,
  };
}

function requireString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  return value;
}

function normalizeEmail(value: unknown): string {
  const email = requireString(value)?.trim().toLowerCase() ?? "";
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    throw new AuthError("Enter a valid email", 400);
  }
  return email;
}

function requirePassword(value: unknown): string {
  const password = requireString(value) ?? "";
  if (password.length < 6) {
    throw new AuthError("Password must be at least 6 characters", 400);
  }
  if (password.length > 128) {
    throw new AuthError("Password must be 128 characters or less", 400);
  }
  return password;
}

function requireName(value: unknown): string {
  const name = requireString(value)?.trim() ?? "";
  if (!name) throw new AuthError("Name is required", 400);
  if (name.length > 60) {
    throw new AuthError("Name must be 60 characters or less", 400);
  }
  return name;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scryptAsync(password, salt, SCRYPT_KEYLEN)) as Buffer;
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = parts[1];
  const hash = parts[2];
  if (!salt || !hash) return false;

  const expected = Buffer.from(hash, "hex");
  if (expected.length === 0) return false;
  const derived = (await scryptAsync(password, salt, expected.length)) as Buffer;
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

async function createSession(userId: ObjectId): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const createdAt = new Date();
  await sessionsCollection().insertOne({
    token,
    userId,
    createdAt,
    expiresAt: sessionExpiry(createdAt, createdAt.getTime()),
  });
  return token;
}

export async function ensureAuthCollections(): Promise<void> {
  await usersCollection().createIndex({ email: 1 }, { unique: true });
  const sessions = sessionsCollection();
  await sessions.createIndex({ token: 1 }, { unique: true });
  await sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });

  // Sessions created before expiry existed: the TTL index ignores docs
  // without expiresAt, so give them one (already-too-old ones expire now).
  const now = Date.now();
  const backfilled = await sessions.updateMany(
    { expiresAt: { $exists: false } },
    [
      {
        $set: {
          expiresAt: {
            $min: [
              { $add: [{ $ifNull: ["$createdAt", new Date(0)] }, config.sessionMaxTtlMs] },
              new Date(now + config.sessionIdleTtlMs),
            ],
          },
        },
      },
    ],
  );
  if (backfilled.modifiedCount > 0) {
    console.log(`[auth] set expiry on ${backfilled.modifiedCount} older session(s)`);
  }
}

export async function registerUser(input: {
  name?: unknown;
  email?: unknown;
  password?: unknown;
}): Promise<{ token: string; user: PublicUser }> {
  const name = requireName(input.name);
  const email = normalizeEmail(input.email);
  const password = requirePassword(input.password);
  const passwordHash = await hashPassword(password);

  try {
    const inserted = await usersCollection().insertOne({
      _id: new ObjectId(),
      name,
      email,
      passwordHash,
      createdAt: new Date(),
    });
    const user: PublicUser = {
      id: inserted.insertedId.toHexString(),
      name,
      email,
      avatar: null,
    };
    const token = await createSession(inserted.insertedId);
    console.log(`[auth] registered ${email}`);
    return { token, user };
  } catch (err) {
    if (err instanceof MongoServerError && err.code === 11000) {
      throw new AuthError("An account with that email already exists", 409);
    }
    throw err;
  }
}

export async function loginUser(input: {
  email?: unknown;
  password?: unknown;
}): Promise<{ token: string; user: PublicUser }> {
  const email = normalizeEmail(input.email);
  const password = requirePassword(input.password);
  const user = await usersCollection().findOne({ email });
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw new AuthError("Invalid email or password", 401);
  }
  const token = await createSession(user._id);
  console.log(`[auth] login ${email}`);
  return { token, user: toPublic(user) };
}

/**
 * Resolves a live session to its user and slides its expiry forward.
 * Expired sessions are rejected here even before the TTL monitor
 * (which runs about once a minute) deletes them.
 */
export async function getUserByToken(token: string): Promise<PublicUser | null> {
  const sessions = sessionsCollection();
  const now = Date.now();
  const session = await sessions.findOne({ token, expiresAt: { $gt: new Date(now) } });
  if (!session) return null;

  const renewed = sessionExpiry(session.createdAt, now);
  if (renewed.getTime() - session.expiresAt.getTime() >= SESSION_RENEW_INTERVAL_MS) {
    await sessions.updateOne({ token }, { $set: { expiresAt: renewed } });
  }

  const user = await usersCollection().findOne({ _id: session.userId });
  if (!user) return null;
  return toPublic(user);
}

/**
 * Changes a signed-in user's password. The live session is the proof of
 * identity (no current-password check, by product decision). Every other
 * session of the user is signed out; the one making the change stays in.
 */
export async function changePassword(
  userId: string,
  currentToken: string,
  input: { newPassword?: unknown },
): Promise<{ signedOutSessions: number }> {
  const newPassword = requirePassword(input.newPassword);

  const _id = new ObjectId(userId);
  const user = await usersCollection().findOne({ _id });
  if (!user) throw new AuthError("Session expired. Sign in again.", 401);
  if (await verifyPassword(newPassword, user.passwordHash)) {
    throw new AuthError("New password must be different from the current one", 400);
  }

  const passwordHash = await hashPassword(newPassword);
  await usersCollection().updateOne(
    { _id, passwordHash: user.passwordHash },
    { $set: { passwordHash, passwordChangedAt: new Date() } },
  );
  const removed = await sessionsCollection().deleteMany({
    userId: _id,
    token: { $ne: currentToken },
  });
  console.log(`[auth] password changed for ${user.email}`);
  return { signedOutSessions: removed.deletedCount };
}

/** Saves the user's profile picture (an allowed emoji, or null for initials). */
export async function setUserAvatar(userId: string, avatar: string | null): Promise<void> {
  await usersCollection().updateOne(
    { _id: new ObjectId(userId) },
    { $set: { avatar } },
  );
}

/** Current profile pictures of the given users, for lists such as call history. */
export async function getAvatars(userIds: string[]): Promise<Map<string, string>> {
  const ids = [...new Set(userIds)]
    .filter((id) => /^[a-f0-9]{24}$/i.test(id))
    .map((id) => new ObjectId(id));
  const result = new Map<string, string>();
  if (!ids.length) return result;
  const users = await usersCollection()
    .find({ _id: { $in: ids }, avatar: { $type: "string" } }, { projection: { avatar: 1 } })
    .toArray();
  for (const user of users) {
    if (user.avatar) result.set(user._id.toHexString(), user.avatar);
  }
  return result;
}

export async function deleteSession(token: string): Promise<void> {
  await sessionsCollection().deleteOne({ token });
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Find accounts by id, email, or exact name (for placing a call). */
export async function findUsersByIdentity(query: string): Promise<PublicUser[]> {
  const q = query.trim();
  if (!q) return [];

  const users = usersCollection();
  if (/^[a-f0-9]{24}$/i.test(q)) {
    const byId = await users.findOne({ _id: new ObjectId(q) });
    if (byId) return [toPublic(byId)];
  }

  const byEmail = await users.findOne({ email: q.toLowerCase() });
  if (byEmail) return [toPublic(byEmail)];

  const matches = await users
    .find({ name: { $regex: `^${escapeRegex(q)}$`, $options: "i" } })
    .limit(5)
    .toArray();
  return matches.map(toPublic);
}
