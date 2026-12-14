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
import { isValidCallId, signedRecordingUrl } from "./recordingAccess.js";
import { mergeCallRecordings } from "./recordingMerge.js";

export interface StorageService {
  saveCallRecordings(callId: string): Promise<void>;
  /**
   * Playable files for one call, with short-lived URLs. Callers must check
   * that the user took part in the call first.
   */
  getRecording(callId: string): Promise<RecordingInfo | null>;
  /**
   * Finishes call folders left on disk: merges recordings a crash left
   * unmerged and, in S3 mode, uploads what an earlier upload failed to send.
   * Skips calls for which isActive returns true (still being written).
   */
  recoverPending(isActive: (callId: string) => boolean): Promise<void>;
}

const AUDIO_EXT = new Set([".webm", ".ogg", ".opus", ".wav", ".mp3"]);

function isAudioFile(name: string): boolean {
  return AUDIO_EXT.has(path.extname(name).toLowerCase());
}

/** ffmpeg's in-progress output (merged.tmp.webm): never a finished file. */
function isTempFile(name: string): boolean {
  return name.toLowerCase().includes(".tmp.");
}

/**
 * Call folders under the recordings dir that are not live: merges any that
 * have tracks but no merged file, removes empty ones, and returns the rest.
 */
async function settleLocalCalls(
  root: string,
  isActive: (callId: string) => boolean,
): Promise<string[]> {
  let entries;
  try {
    entries = await fsp.readdir(root, { withFileTypes: true });
  } catch {
    return [];
  }

  const settled: string[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !isValidCallId(entry.name)) continue;
    const callId = entry.name;
    if (isActive(callId)) continue;

    const dir = path.join(root, callId);
    const names = await fsp.readdir(dir).catch(() => null);
    if (!names) continue;
    if (names.length === 0) {
      await fsp.rmdir(dir).catch(() => undefined);
      continue;
    }
    if (!names.some(isCombinedAudio) && names.some((n) => isAudioFile(n) && !isTempFile(n))) {
      console.log(`[storage] merging unfinished recording ${callId}`);
      await mergeCallRecordings(dir);
    }
    settled.push(callId);
  }
  return settled;
}

/** Records UI only plays the mixed file, not the separate tracks. */
function isCombinedAudio(name: string): boolean {
  const base = path.basename(name).toLowerCase();
  return base.startsWith("merged.") && !isTempFile(base) && isAudioFile(base);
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
    // Files are already in place; a call with no audio has no folder.
    console.log(`[storage] local keep recordings/${callId}/`);
  }

  async getRecording(callId: string): Promise<RecordingInfo | null> {
    return readLocalCall(this.root, callId, signedRecordingUrl);
  }

  async recoverPending(isActive: (callId: string) => boolean): Promise<void> {
    await settleLocalCalls(this.root, isActive);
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

    const files = entries.filter(
      (e) => e.isFile() && isAudioFile(e.name) && !isTempFile(e.name),
    );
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
            // Plays in both <audio> and <video>; video calls need the latter.
            ContentType: "video/webm",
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

  /** Any call folder still on disk is one whose upload has not succeeded. */
  async recoverPending(isActive: (callId: string) => boolean): Promise<void> {
    const pending = await settleLocalCalls(config.recordingsDir, isActive);
    for (const callId of pending) {
      if (isActive(callId)) continue;
      console.log(`[storage] retrying upload for ${callId}`);
      await this.saveCallRecordings(callId);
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
