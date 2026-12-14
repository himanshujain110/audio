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

interface StreamInfo {
  audio: boolean;
  video: boolean;
}

/**
 * Which streams a file holds. ffmpeg-static ships no ffprobe, so read the
 * stream list `ffmpeg -i` prints (it exits non-zero without an output: fine).
 */
function probeStreams(filePath: string): Promise<StreamInfo> {
  const bin = resolveFfmpegPath();
  return new Promise((resolve) => {
    const child = spawn(bin, ["-hide_banner", "-i", filePath], {
      windowsHide: true,
    });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    const done = () =>
      resolve({
        audio: /Stream #\d+:\d+.*: Audio:/.test(stderr),
        video: /Stream #\d+:\d+.*: Video:/.test(stderr),
      });
    child.on("error", () => resolve({ audio: true, video: false }));
    child.on("close", done);
  });
}

/**
 * Each picture in the merged video: one 16:9 tile (cameras send 16:9),
 * fitted without stretching. Two tiles: 1920×540.
 */
const TILE_W = 960;
const TILE_H = 540;
const MERGED_FPS = 30;

function tileFilter(input: number, label: string): string {
  return (
    `[${input}:v]scale=${TILE_W}:${TILE_H}:force_original_aspect_ratio=decrease,` +
    `pad=${TILE_W}:${TILE_H}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,` +
    `fps=${MERGED_FPS}[${label}]`
  );
}

/**
 * ffmpeg arguments that put both sides in one file: caller on the left,
 * callee on the right, both voices mixed.
 */
function videoMergeArgs(
  inputs: { path: string; info: StreamInfo }[],
  outPath: string,
): string[] {
  const args = ["-y"];
  for (const input of inputs) args.push("-i", input.path);

  const filters: string[] = [];
  const videoLabels: string[] = [];
  inputs.forEach((input, i) => {
    if (!input.info.video) return;
    const label = `v${i}`;
    filters.push(tileFilter(i, label));
    videoLabels.push(`[${label}]`);
  });
  if (videoLabels.length === 2) {
    filters.push(`${videoLabels.join("")}hstack=inputs=2[vout]`);
  } else {
    filters.push(`${videoLabels[0]}null[vout]`);
  }

  const audioLabels = inputs
    .map((input, i) => (input.info.audio ? `[${i}:a]` : ""))
    .filter(Boolean);
  if (audioLabels.length === 2) {
    filters.push(
      `${audioLabels.join("")}amix=inputs=2:duration=longest:dropout_transition=0[aout]`,
    );
  } else if (audioLabels.length === 1) {
    filters.push(`${audioLabels[0]}anull[aout]`);
  }

  args.push("-filter_complex", filters.join(";"), "-map", "[vout]");
  if (audioLabels.length) {
    args.push("-map", "[aout]", "-c:a", "libopus", "-b:a", "64k");
  }
  // "good" quality VP8 (not "realtime"): a sharper recording, still
  // merged in about a quarter of the call's length, after it ends.
  args.push(
    "-c:v",
    "libvpx",
    "-deadline",
    "good",
    "-cpu-used",
    "4",
    "-b:v",
    videoLabels.length === 2 ? "2500k" : "1500k",
    "-crf",
    "8",
    "-qmin",
    "4",
    "-qmax",
    "40",
    "-auto-alt-ref",
    "0",
    "-threads",
    "4",
    outPath,
  );
  return args;
}

/**
 * Mix caller.webm + callee.webm into merged.webm after the call. On video
 * calls the pictures sit side by side. Never throws — logs and keeps the
 * separate files on failure.
 */
export async function mergeCallRecordings(callDir: string): Promise<void> {
  const callerPath = path.join(callDir, "caller.webm");
  const calleePath = path.join(callDir, "callee.webm");
  const mergedPath = path.join(callDir, "merged.webm");
  const tmpPath = path.join(callDir, "merged.tmp.webm");

  const hasCaller = await fileExists(callerPath);
  const hasCallee = await fileExists(calleePath);

  if (!hasCaller && !hasCallee) {
    console.warn(`[record] no media files to merge in ${callDir}`);
    return;
  }

  try {
    const inputs = [
      ...(hasCaller ? [{ path: callerPath }] : []),
      ...(hasCallee ? [{ path: calleePath }] : []),
    ];
    const probed = await Promise.all(
      inputs.map(async (input) => ({ ...input, info: await probeStreams(input.path) })),
    );

    if (probed.some((input) => input.info.video)) {
      await runFfmpeg(videoMergeArgs(probed, tmpPath));
      await fs.rename(tmpPath, mergedPath);
      console.log(`[record] merged video → ${mergedPath}`);
      return;
    }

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
