import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import {
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { config } from "../config.js";
import type { RecordingInfo } from "../types/call.js";
import { signedRecordingUrl } from "./recordingAccess.js";

export interface StorageService {
  saveCallRecordings(callId: string): Promise<void>;
  /**
   * Playable files for one call, with short-lived URLs. Callers must check
   * that the user took part in the call first.
   */
  getRecording(callId: string): Promise<RecordingInfo | null>;
}

const AUDIO_EXT = new Set([".webm", ".ogg", ".opus", ".wav", ".mp3"]);

function isAudioFile(name: string): boolean {
  return AUDIO_EXT.has(path.extname(name).toLowerCase());
}

/** Records UI only plays the mixed file, not the separate tracks. */
function isCombinedAudio(name: string): boolean {
  const base = path.basename(name).toLowerCase();
  return base.startsWith("merged.") && isAudioFile(base);
}

function ensureDirSync(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

async function readLocalCall(
  root: string,
  callId: string,
  urlFor: (callId: string, fileName: string) => string,
): Promise<RecordingInfo | null> {
  const dir = path.join(root, callId);
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return null;
  }

  const files = [];
  let createdAt = Date.now();

  for (const entry of entries) {
    if (!entry.isFile() || !isCombinedAudio(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const st = await fsp.stat(full);
    if (st.size <= 0) continue;
    files.push({
      name: entry.name,
      url: urlFor(callId, entry.name),
      size: st.size,
    });
    createdAt = Math.min(createdAt, st.mtimeMs);
  }

  if (files.length === 0) return null;

  files.sort((a, b) => a.name.localeCompare(b.name));
  return { callId, files, createdAt };
}

/** Files already on disk — listing only. */
export class LocalStorageService implements StorageService {
  constructor(private readonly root: string) {
    ensureDirSync(root);
  }

  async saveCallRecordings(callId: string): Promise<void> {
    ensureDirSync(path.join(this.root, callId));
    console.log(`[storage] local keep recordings/${callId}/`);
  }

  async getRecording(callId: string): Promise<RecordingInfo | null> {
    return readLocalCall(this.root, callId, signedRecordingUrl);
  }
}

/** Upload to S3 after each call; list via presigned URLs. */
export class S3StorageService implements StorageService {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly prefix = "recordings/";

  constructor() {
    const { region, bucket, accessKeyId, secretAccessKey } = config.aws;
    if (!region || !bucket || !accessKeyId || !secretAccessKey) {
      throw new Error("S3 storage requires AWS_REGION, AWS_S3_BUCKET, and credentials");
    }

    this.bucket = bucket;
    this.client = new S3Client({
      region,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });
  }

  private keyFor(callId: string, fileName: string): string {
    return `${this.prefix}${callId}/${fileName}`;
  }

  async saveCallRecordings(callId: string): Promise<void> {
    ensureDirSync(config.recordingsDir);
    const dir = path.join(config.recordingsDir, callId);
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch (err) {
      console.warn(`[storage] nothing to upload for ${callId}`, err);
      return;
    }

    const files = entries.filter((e) => e.isFile() && isAudioFile(e.name));
    if (files.length === 0) {
      console.warn(`[storage] no audio files for ${callId}`);
      return;
    }

    try {
      for (const file of files) {
        const full = path.join(dir, file.name);
        const body = await fsp.readFile(full);
        await this.client.send(
          new PutObjectCommand({
            Bucket: this.bucket,
            Key: this.keyFor(callId, file.name),
            Body: body,
            ContentType: "audio/webm",
          }),
        );
        console.log(`[storage] uploaded s3://${this.bucket}/${this.keyFor(callId, file.name)}`);
      }

      // Delete local folder only after every file uploaded
      await fsp.rm(dir, { recursive: true, force: true });
      console.log(`[storage] removed local ${dir}`);
    } catch (err) {
      console.error(
        `[storage] S3 upload failed for ${callId} — keeping local files`,
        err,
      );
    }
  }

  async getRecording(callId: string): Promise<RecordingInfo | null> {
    const page = await this.client.send(
      new ListObjectsV2Command({
        Bucket: this.bucket,
        Prefix: `${this.prefix}${callId}/`,
      }),
    );

    const info: RecordingInfo = { callId, files: [], createdAt: Date.now() };
    for (const obj of page.Contents ?? []) {
      if (!obj.Key || obj.Size == null || obj.Size <= 0) continue;
      const name = obj.Key.slice(this.prefix.length + callId.length + 1);
      if (!name || name.includes("/") || !isCombinedAudio(name)) continue;

      const url = await getSignedUrl(
        this.client,
        new GetObjectCommand({ Bucket: this.bucket, Key: obj.Key }),
        { expiresIn: 15 * 60 },
      );
      info.files.push({ name, url, size: obj.Size });
      if (obj.LastModified) {
        info.createdAt = Math.min(info.createdAt, obj.LastModified.getTime());
      }
    }

    if (info.files.length === 0) return null;
    info.files.sort((a, b) => a.name.localeCompare(b.name));
    return info;
  }
}

export function createStorageService(): StorageService {
  if (config.storageMode === "s3") {
    return new S3StorageService();
  }
  return new LocalStorageService(config.recordingsDir);
}
