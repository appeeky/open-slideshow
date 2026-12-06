/**
 * Lines in Arabic, Hebrew, Thai and Devanagari are shaped with HarfBuzz and drawn as SVG paths.
 * The slide renderer cannot join Arabic letters, place their marks, or order
 * right-to-left words, so those lines never go through it as text.
 */
import { inflateSync } from "node:zlib";
import bidiFactory from "bidi-js";
import type opentype from "opentype.js";
import { pickFont, fontBytes, isEmoji } from "./fonts.js";
import type { FontRole } from "./themes.js";

type HarfBuzz = typeof import("harfbuzzjs");
interface HbFont {
  font: InstanceType<HarfBuzz["Font"]>;
  upem: number;
}

let hb: HarfBuzz | null = null;
const bidi = bidiFactory();

/** Text that needs shaping: Arabic, Hebrew, Thai or Devanagari. */
export const COMPLEX = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Thai}\p{Script=Devanagari}]/u;

export async function initShaper(): Promise<void> {
  hb ??= await import("harfbuzzjs");
}

export const shaperReady = (): boolean => hb !== null;

/** WOFF 1.0 → plain OpenType: HarfBuzz reads only uncompressed fonts. */
export function woffToSfnt(w: Buffer): Buffer {
  if (w.toString("latin1", 0, 4) !== "wOFF") return w;
  const flavor = w.readUInt32BE(4);
  const n = w.readUInt16BE(12);
  const head = Buffer.alloc(12 + 16 * n);
  head.writeUInt32BE(flavor, 0);
  head.writeUInt16BE(n, 4);
  let es = 0;
  while (1 << (es + 1) <= n) es++;
  head.writeUInt16BE((1 << es) * 16, 6);
  head.writeUInt16BE(es, 8);
  head.writeUInt16BE(n * 16 - (1 << es) * 16, 10);
  const bodies: Buffer[] = [];
  let offset = head.length;
  for (let i = 0; i < n; i++) {
    const p = 44 + i * 20;
    const tag = w.readUInt32BE(p);
    const off = w.readUInt32BE(p + 4);
    const comp = w.readUInt32BE(p + 8);
    const orig = w.readUInt32BE(p + 12);
    const sum = w.readUInt32BE(p + 16);
    const raw = w.subarray(off, off + comp);
    const data = comp < orig ? inflateSync(raw) : raw;
    const q = 12 + i * 16;
    head.writeUInt32BE(tag, q);
    head.writeUInt32BE(sum, q + 4);
    head.writeUInt32BE(offset, q + 8);
    head.writeUInt32BE(orig, q + 12);
    const pad = (4 - (data.length % 4)) % 4;
    bodies.push(data, Buffer.alloc(pad));
    offset += data.length + pad;
  }
  return Buffer.concat([head, ...bodies]);
}

const hbFonts = new Map<string, HbFont>();
function hbFont(f: opentype.Font): HbFont | null {
  const bytes = fontBytes(f);
  if (!bytes || !hb) return null;
  let h = hbFonts.get(bytes.key);
  if (!h) {
    const face = new hb.Face(new hb.Blob(woffToSfnt(bytes.data)));
    h = { font: new hb.Font(face), upem: face.upem };
    hbFonts.set(bytes.key, h);
  }
  return h;
}

const paths = new Map<string, string>();
function glyphPath(key: string, h: HbFont, gid: number): string {
  const k = `${key}|${gid}`;
  let d = paths.get(k);
  if (d === undefined) {
    d = h.font.glyphToPath(gid);
    paths.set(k, d);
  }
  return d;
}

export interface ShapedGlyph {
  /** SVG path in font units; draw with translate(x, baseline) scale(scale, -scale). */
  d: string;
  x: number;
  dy: number;
  scale: number;
  accent: boolean;
}

export interface ShapedLine {
  glyphs: ShapedGlyph[];
  width: number;
  rtl: boolean;
  /** Visual x ranges of the accent words, for highlight boxes and underlines. */
  accentSpans: { x0: number; x1: number }[];
}

interface Segment {
  start: number;
  end: number;
  level: number;
  accent: boolean;
  font: opentype.Font | null;
}

const inherits = (ch: string) => /[\p{M}\p{Cf}\s]/u.test(ch);

/** Shapes one line of runs (accent or not), in visual order. */
export function shapeLine(role: FontRole, runs: { text: string; accent: boolean }[], size: number, locale?: string): ShapedLine {
  const text = runs.map((r) => r.text).join("");
  const accentAt: boolean[] = [];
  for (const r of runs) for (let i = 0; i < r.text.length; i++) accentAt.push(r.accent);
  const { levels, paragraphs } = bidi.getEmbeddingLevels(text);
  const baseLevel = paragraphs[0]?.level ?? 0;

  // Split into segments of one bidi level, one accent state and one font.
  const segs: Segment[] = [];
  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i)!;
    const ch = String.fromCodePoint(cp);
    const len = ch.length;
    const prev = segs[segs.length - 1];
    const level = levels[i]!;
    const accent = accentAt[i]!;
    let font: opentype.Font | null;
    if (isEmoji(ch)) font = null;
    else if (prev && prev.font && inherits(ch) && prev.font.charToGlyphIndex(ch) > 0) font = prev.font;
    else font = pickFont(role, ch, locale);
    if (prev && prev.level === level && prev.accent === accent && prev.font === font) prev.end = i + len;
    else segs.push({ start: i, end: i + len, level, accent, font });
    i += len;
  }

  // Unicode rule L2: from the highest level down to the lowest odd one, reverse runs at that level or above.
  const order = segs.map((_, i) => i);
  const max = Math.max(baseLevel, ...segs.map((s) => s.level));
  const minOdd = Math.min(...segs.map((s) => s.level).filter((l) => l % 2 === 1), max + 1);
  for (let lvl = max; lvl >= minOdd && lvl > 0; lvl--) {
    for (let i = 0; i < order.length; ) {
      if (segs[order[i]!]!.level >= lvl) {
        let j = i;
        while (j + 1 < order.length && segs[order[j + 1]!]!.level >= lvl) j++;
        order.splice(i, j - i + 1, ...order.slice(i, j + 1).reverse());
        i = j + 1;
      } else i++;
    }
  }

  const glyphs: ShapedGlyph[] = [];
  const accentSpans: { x0: number; x1: number }[] = [];
  let x = 0;
  for (const idx of order) {
    const seg = segs[idx]!;
    const x0 = x;
    const chunk = text.slice(seg.start, seg.end);
    const h = seg.font && hb ? hbFont(seg.font) : null;
    if (!h || !hb) {
      // Emoji, or a letter no font has: keep its room so the line keeps its width.
      for (const ch of chunk) if (!inherits(ch)) x += size * (isEmoji(ch) ? 1.15 : 0.6);
    } else {
      const key = fontBytes(seg.font!)!.key;
      const buf = new hb.Buffer();
      buf.addText(chunk);
      buf.guessSegmentProperties();
      buf.setDirection(seg.level % 2 ? hb.Direction.RTL : hb.Direction.LTR);
      if (locale) buf.setLanguage(locale);
      hb.shape(h.font, buf);
      const k = size / h.upem;
      for (const g of buf.getGlyphInfosAndPositions()) {
        const d = glyphPath(key, h, g.codepoint);
        if (d) glyphs.push({ d, x: x + (g.xOffset ?? 0) * k, dy: -(g.yOffset ?? 0) * k, scale: k, accent: seg.accent });
        x += (g.xAdvance ?? 0) * k;
      }
    }
    if (seg.accent) {
      const last = accentSpans[accentSpans.length - 1];
      if (last && Math.abs(last.x1 - x0) < 0.5) last.x1 = x;
      else accentSpans.push({ x0, x1: x });
    }
  }
  return { glyphs, width: x, rtl: baseLevel % 2 === 1, accentSpans };
}

export function shapedWidth(role: FontRole, text: string, size: number, locale?: string): number {
  return shapeLine(role, [{ text, accent: false }], size, locale).width;
}
