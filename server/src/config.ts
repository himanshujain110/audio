import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import type { IceServerConfig } from "./types/call.js";

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/** Project root = server/ (one level above src/) */
const SERVER_ROOT = path.resolve(__dirname, "..");

export type StorageMode = "local" | "s3";

export interface AppConfig {
  port: number;
  storageMode: StorageMode;
  /** Browser origins allowed to call the API / Socket.IO ("*" = any). */
  corsOrigins: string[] | "*";
  /** When false, calls are relayed live only: nothing is written to disk or S3. */
  recordingEnabled: boolean;
  recordingsDir: string;
  ffmpegPath: string | undefined;
  stunUrl: string;
  turnUrl: string | undefined;
  turnUsername: string | undefined;
  turnPassword: string | undefined;
  aws: {
    region: string | undefined;
    bucket: string | undefined;
    accessKeyId: string | undefined;
    secretAccessKey: string | undefined;
  };
  /** Ring timeout in milliseconds */
  ringTimeoutMs: number;
  /** ICE servers for both server PCs and browser clients */
  iceServers: IceServerConfig[];
  mongoUri: string;
  /** Database name on the cluster. Defaults to "audio". */
  mongoDbName: string;
}

function requireEnv(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === "") {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function optionalEnv(name: string): string | undefined {
  const value = process.env[name];
  if (value === undefined || value.trim() === "") return undefined;
  return value.trim();
}

function parseStorageMode(raw: string): StorageMode {
  if (raw === "local" || raw === "s3") return raw;
  throw new Error(`STORAGE_MODE must be "local" or "s3", got "${raw}"`);
}

function buildIceServers(
  stunUrl: string,
  turnUrl: string | undefined,
  turnUsername: string | undefined,
  turnPassword: string | undefined,
): IceServerConfig[] {
  const servers: IceServerConfig[] = [{ urls: stunUrl }];

  if (turnUrl) {
    if (!turnUsername || !turnPassword) {
      throw new Error(
        "TURN_URL is set but TURN_USERNAME and TURN_PASSWORD are required",
      );
    }
    servers.push({
      urls: turnUrl,
      username: turnUsername,
      credential: turnPassword,
    });
  }

  return servers;
}

function loadConfig(): AppConfig {
  const storageMode = parseStorageMode(
    process.env.STORAGE_MODE?.trim() || "local",
  );

  const port = Number(process.env.PORT ?? "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT must be an integer 1–65535, got "${process.env.PORT}"`);
  }

  const recordingsDirRaw = process.env.RECORDINGS_DIR || "./recordings";
  const recordingsDir = path.isAbsolute(recordingsDirRaw)
    ? recordingsDirRaw
    : path.resolve(SERVER_ROOT, recordingsDirRaw);

  const mongoUri = requireEnv("MONGODB_URI");
  const mongoDbName = optionalEnv("MONGODB_DB") ?? "audio";

  const stunUrl = requireEnv("STUN_URL", "stun:stun.l.google.com:19302");
  const turnUrl = optionalEnv("TURN_URL");
  const turnUsername = optionalEnv("TURN_USERNAME");
  const turnPassword = optionalEnv("TURN_PASSWORD");

  const aws = {
    region: optionalEnv("AWS_REGION"),
    bucket: optionalEnv("AWS_S3_BUCKET"),
    accessKeyId: optionalEnv("AWS_ACCESS_KEY_ID"),
    secretAccessKey: optionalEnv("AWS_SECRET_ACCESS_KEY"),
  };

  // Recording is off unless explicitly enabled; calls are then live-relay only.
  const recordingEnabled =
    process.env.RECORDING_ENABLED?.trim().toLowerCase() === "true";

  // S3 credentials are only needed when recordings are actually uploaded.
  if (recordingEnabled && storageMode === "s3") {
    const missing = (
      [
        ["AWS_REGION", aws.region],
        ["AWS_S3_BUCKET", aws.bucket],
        ["AWS_ACCESS_KEY_ID", aws.accessKeyId],
        ["AWS_SECRET_ACCESS_KEY", aws.secretAccessKey],
      ] as const
    )
      .filter(([, v]) => !v)
      .map(([k]) => k);

    if (missing.length > 0) {
      throw new Error(
        `STORAGE_MODE=s3 requires: ${missing.join(", ")}`,
      );
    }
  }

  // Comma-separated list, e.g. "https://my-app.vercel.app". Unset/"*" = allow any.
  const corsRaw = optionalEnv("CORS_ORIGIN") ?? "*";
  const corsOrigins: string[] | "*" =
    corsRaw === "*"
      ? "*"
      : corsRaw
          .split(",")
          .map((o) => o.trim().replace(/\/+$/, ""))
          .filter(Boolean);

  return {
    port,
    corsOrigins,
    storageMode,
    recordingEnabled,
    recordingsDir,
    ffmpegPath: optionalEnv("FFMPEG_PATH"),
    stunUrl,
    turnUrl,
    turnUsername,
    turnPassword,
    aws,
    ringTimeoutMs: 30_000,
    iceServers: buildIceServers(stunUrl, turnUrl, turnUsername, turnPassword),
    mongoUri,
    mongoDbName,
  };
}

export const config: AppConfig = loadConfig();
export { SERVER_ROOT };
