import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { freshRenders } from "./decks.js";
import { SIZES, type SizeId } from "./schema.js";
import { themeFor } from "./render.js";
import { loadDeck, rendersDir, UserError, type Workspace } from "./workspace.js";

const run = promisify(execFile);

export interface VideoOptions {
  /** Seconds each slide stays on screen. */
  seconds?: number;
  /** Seconds of crossfade between slides; 0 cuts. */
  fade?: number;
  /** The video frame; slides of another shape sit in the middle on the theme's background. */
  size?: SizeId;
}

/** ffmpeg's arguments to turn the slides into one MP4, without sound (music is added in the app). */
export function videoArgs(files: string[], out: string, o: Required<VideoOptions> & { background: string }): string[] {
  const { width: W, height: H } = SIZES[o.size];
  const args: string[] = ["-y"];
  const hold = o.seconds + o.fade;
  for (const f of files) args.push("-loop", "1", "-t", hold.toFixed(2), "-i", f);
  const bg = o.background.replace("#", "0x");
  const parts = files.map((_, i) => `[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=decrease:out_range=tv,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=${bg},setsar=1,fps=30,format=yuv420p[s${i}]`);
  let last = "s0";
  if (files.length === 1) parts.push("[s0]null[v]");
  else if (o.fade > 0)
    for (let i = 1; i < files.length; i++) {
      const offset = (o.seconds * i).toFixed(2);
      const label = i === files.length - 1 ? "v" : `x${i}`;
      parts.push(`[${last}][s${i}]xfade=transition=fade:duration=${o.fade.toFixed(2)}:offset=${offset}[${label}]`);
      last = label;
    }
  else parts.push(`${files.map((_, i) => `[s${i}]`).join("")}concat=n=${files.length}:v=1:a=0[v]`);
  args.push("-filter_complex", parts.join(";"), "-map", "[v]", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", out);
  return args;
}

/**
 * The rendered slides as a short MP4 for Reels, Shorts or a TikTok video post: each slide for a
 * few seconds, with a soft fade. Needs ffmpeg on this machine (or FFMPEG_PATH).
 */
export async function renderVideo(ws: Workspace, id: string, opts: VideoOptions = {}): Promise<{ file: string; seconds: number }> {
  const deck = loadDeck(ws, id);
  const manifest = freshRenders(ws, deck);
  const o = { seconds: Math.min(Math.max(opts.seconds ?? 2.5, 1), 10), fade: Math.min(Math.max(opts.fade ?? 0.35, 0), 1), size: opts.size ?? "9:16" };
  if (o.fade >= o.seconds) throw new UserError("fade must be shorter than seconds");
  const files = manifest.files.map((f) => join(rendersDir(ws, id), f));
  const out = join(rendersDir(ws, id), "video.mp4");
  const ffmpeg = process.env.FFMPEG_PATH ?? "ffmpeg";
  if (process.env.FFMPEG_PATH && !existsSync(process.env.FFMPEG_PATH)) throw new UserError(`FFMPEG_PATH points to ${process.env.FFMPEG_PATH}, which does not exist`);
  try {
    await run(ffmpeg, videoArgs(files, out, { ...o, background: themeFor(deck).colors.bg }), { timeout: 300_000, maxBuffer: 8 * 1024 * 1024 });
  } catch (e) {
    const err = e as NodeJS.ErrnoException & { stderr?: string };
    if (err.code === "ENOENT") throw new UserError("making a video needs ffmpeg: install it (macOS: brew install ffmpeg; Windows: winget install ffmpeg; Linux: your package manager) or set FFMPEG_PATH");
    throw new UserError(`ffmpeg failed: ${String(err.stderr ?? err.message).trim().split("\n").slice(-3).join(" ")}`);
  }
  return { file: out, seconds: Math.round((o.seconds * files.length) * 10) / 10 };
}
