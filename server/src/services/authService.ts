import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { MongoServerError, ObjectId } from "mongodb";
import { getDb } from "../db.js";

const scryptAsync = promisify(scrypt);
const SCRYPT_KEYLEN = 32;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface PublicUser {
  id: string;
  name: string;
  email: string;
}

interface UserDoc {
  _id: ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  createdAt: Date;
}

interface SessionDoc {
  token: string;
  userId: ObjectId;
  createdAt: Date;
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
  return { id: user._id.toHexString(), name: user.name, email: user.email };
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
  await sessionsCollection().insertOne({
    token,
    userId,
    createdAt: new Date(),
  });
  return token;
}

export async function ensureAuthCollections(): Promise<void> {
  await usersCollection().createIndex({ email: 1 }, { unique: true });
  await sessionsCollection().createIndex({ token: 1 }, { unique: true });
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

export async function getUserByToken(token: string): Promise<PublicUser | null> {
  const session = await sessionsCollection().findOne({ token });
  if (!session) return null;
  const user = await usersCollection().findOne({ _id: session.userId });
  if (!user) return null;
  return toPublic(user);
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
