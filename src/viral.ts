import sharp from "sharp";
import { download } from "./images.js";
import { AppeekyClient, type ViralPost } from "./publish.js";
import { UserError } from "./workspace.js";

/*
 * What already works on TikTok for a topic: the most liked photo slideshows, found through
 * Appeeky. For studying hooks and shapes, never for copying them: the posts and their images
 * belong to the people who made them.
 */

export type ViralKind = "slideshow" | "video" | "any";
export type ViralSince = "week" | "month" | "quarter" | "half" | "any";

export async function viralSearch(query: string, opts: { kind?: ViralKind; since?: ViralSince; limit?: number } = {}): Promise<ViralPost[]> {
  if (!process.env.APPEEKY_API_KEY) throw new UserError("set APPEEKY_API_KEY (your key from appeeky.com) to search what works on TikTok; each search costs $0.01 from your Appeeky balance");
  const { posts } = await new AppeekyClient().viral(query, opts);
  return posts ?? [];
}

const compact = (n: number | null) => (n == null ? "?" : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n));

/** One line per post, for a terminal or a model: numbers, slide count, the caption. */
export function viralLines(posts: ViralPost[]): string[] {
  return posts.map((p, i) => `${i + 1}. ${compact(p.likes)} likes · ${compact(p.views)} views${p.slideCount ? ` · ${p.slideCount} slides` : ""} — ${p.caption.replace(/\s+/g, " ").slice(0, 140) || "(no caption)"}  ${p.url}`);
}

/** The covers side by side, numbered, so the agent can read the hooks written on them. */
export async function viralSheet(posts: ViralPost[], max = 12): Promise<Buffer | null> {
  const picked = posts.slice(0, max);
  const thumbs = await Promise.all(
    picked.map(async (p) => {
      const src = p.images[0];
      if (!src) return null;
      try {
        return await sharp(await download(src), { limitInputPixels: 40_000_000 }).rotate().resize(300, 533, { fit: "cover" }).jpeg().toBuffer();
      } catch {
        return null;
      }
    }),
  );
  const ok = thumbs.flatMap((t, i) => (t ? [{ t, i }] : []));
  if (!ok.length) return null;
  const { contactSheet } = await import("./render.js");
  return contactSheet(ok.map((x) => x.t), "9:16", Math.min(ok.length, 6), ok.map((x) => `${x.i + 1}. ${compact(picked[x.i]!.likes)} likes`));
}
