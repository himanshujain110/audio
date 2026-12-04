import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import ffmpegStatic from "ffmpeg-static";
import { config } from "../config.js";

function resolveFfmpegPath(): string {
  if (config.ffmpegPath) return config.ffmpegPath;

  const bin =
    typeof ffmpegStatic === "string"
      ? ffmpegStatic
      : ((ffmpegStatic as { default?: string | null } | null)?.default ?? null);

  if (!bin) {
    throw new Error(
      "ffmpeg binary not found (set FFMPEG_PATH or install ffmpeg-static)",
    );
  }
  return bin;
}

function runFfmpeg(args: string[]): Promise<void> {
  const bin = resolveFfmpegPath();
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { windowsHide: true });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited ${code}: ${stderr.slice(-800)}`));
    });
  });
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    const st = await fs.stat(filePath);
    return st.isFile() && st.size > 0;
  } catch {
    return false;
  }
}

/**
 * Mix caller.webm + callee.webm into merged.webm after the call.
 * Never throws — logs and keeps the separate files on failure.
 */
export async function mergeCallRecordings(callDir: string): Promise<void> {
  const callerPath = path.join(callDir, "caller.webm");
  const calleePath = path.join(callDir, "callee.webm");
  const mergedPath = path.join(callDir, "merged.webm");
  const tmpPath = path.join(callDir, "merged.tmp.webm");

  const hasCaller = await fileExists(callerPath);
  const hasCallee = await fileExists(calleePath);

  if (!hasCaller && !hasCallee) {
    console.warn(`[record] no audio files to merge in ${callDir}`);
    return;
  }

  try {
    if (hasCaller && !hasCallee) {
      await fs.copyFile(callerPath, mergedPath);
      console.log(`[record] merged = caller only → ${mergedPath}`);
      return;
    }

    if (!hasCaller && hasCallee) {
      await fs.copyFile(calleePath, mergedPath);
      console.log(`[record] merged = callee only → ${mergedPath}`);
      return;
    }

    await runFfmpeg([
      "-y",
      "-i",
      callerPath,
      "-i",
      calleePath,
      "-filter_complex",
      "amix=inputs=2:duration=longest:dropout_transition=0",
      "-c:a",
      "libopus",
      "-b:a",
      "64k",
      tmpPath,
    ]);

    await fs.rename(tmpPath, mergedPath);
    console.log(`[record] merged → ${mergedPath}`);
  } catch (err) {
    console.error(`[record] merge failed for ${callDir}`, err);
    try {
      await fs.unlink(tmpPath);
    } catch {
      /* ignore */
    }
  }
}
