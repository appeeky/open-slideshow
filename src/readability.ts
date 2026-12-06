import sharp from "sharp";
import { SIZES, type SizeId } from "./schema.js";
import type { LineRect, SlideIssue } from "./render.js";

export interface Zone {
  /** What the app draws there. */
  label: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Where TikTok draws its own buttons and text over a photo post, in slide pixels. A 4:5 or 1:1
 * slide is shown full width in the middle of a 9:16 screen, so the screen's zones are moved onto it.
 */
export function tiktokZones(size: SizeId): Zone[] {
  const { width: W, height: H } = SIZES[size];
  const screenH = Math.round((W * 16) / 9);
  const offset = Math.round((screenH - H) / 2);
  const toSlide = (y: number) => Math.min(H, Math.max(0, Math.round(y * screenH - offset)));
  const zones: Zone[] = [
    { label: "like, comment and share buttons", x0: Math.round(W * 0.87), y0: toSlide(0.42), x1: W, y1: toSlide(0.9) },
    { label: "caption and account name", x0: 0, y0: toSlide(0.8), x1: W, y1: H },
    { label: "top tabs", x0: 0, y0: 0, x1: W, y1: toSlide(0.085) },
  ];
  return zones.filter((z) => z.y1 - z.y0 > 4);
}

const overlaps = (r: LineRect, z: Zone) => r.x0 < z.x1 && r.x1 > z.x0 && r.y0 < z.y1 && r.y1 > z.y0;

/** Lines of text that sit under TikTok's buttons or caption. */
export function tiktokIssues(lines: LineRect[] | undefined, size: SizeId, index: number): SlideIssue[] {
  if (!lines?.length) return [];
  const out: SlideIssue[] = [];
  for (const z of tiktokZones(size)) {
    const hit = lines.filter((l) => overlaps(l, z));
    if (!hit.length) continue;
    const fix = z.label.startsWith("like") ? `shorten the long lines (photo themes can also move the words with text_position)${size === "9:16" ? "" : ", or use 9:16"}` : "move the words toward the middle (text_position on photo themes) or cut words";
    out.push({ slide: index, level: "warning", code: "tiktok-ui", message: `slide ${index + 1}: ${hit.length} line${hit.length === 1 ? "" : "s"} of text ${hit.length === 1 ? "sits" : "sit"} under TikTok's ${z.label}; ${fix}` });
  }
  return out;
}

/** The slides with TikTok's zones drawn over them, so a person can see what the app covers. */
export async function safeZoneSlide(jpg: Buffer, size: SizeId): Promise<Buffer> {
  const { width: W, height: H } = SIZES[size];
  const rects = tiktokZones(size)
    .map((z) => `<rect x="${z.x0}" y="${z.y0}" width="${z.x1 - z.x0}" height="${z.y1 - z.y0}" fill="#ff2d55" fill-opacity="0.28" stroke="#ff2d55" stroke-width="4"/>`)
    .join("");
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${rects}</svg>`);
  return sharp(jpg).composite([{ input: svg }]).jpeg({ quality: 85 }).toBuffer();
}
