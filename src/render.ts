import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";
import { satoriFonts, missingChars, glyphReport, fontStack, ensureScriptFonts, SCRIPTS, pickFont, measure } from "./fonts.js";
import { COMPLEX, shaperReady, shapeLine } from "./shape.js";
import { fit, plainText, upperCase, isRtl, type Fitted, type Line } from "./text.js";
import { SIZES, type Deck, type Series, type Slide, type SizeId, type TextStyle } from "./schema.js";
import { getTheme, withColors, readableOn, mix, luminance, type Theme, type FontRole } from "./themes.js";

export const RENDERER_VERSION = "1";

// ---------- element helpers (satori takes React-like objects) ----------
type Style = Record<string, string | number | undefined>;
export interface El {
  type: string;
  props: { style?: Style; children?: Child | Child[]; src?: string; width?: number; height?: number };
}
type Child = El | string;
const el = (type: string, style: Style, children?: Child | Child[], extra: Omit<El["props"], "style" | "children"> = {}): El => ({
  type,
  props: { style, ...(children === undefined ? {} : { children }), ...extra },
});
const div = (style: Style, children?: Child | Child[]) => el("div", { display: "flex", ...style }, children);

export interface RenderBrand {
  name?: string;
  handle?: string;
  /** Absolute path of the app icon, when there is one. */
  icon?: string;
}

export interface RenderContext {
  theme: Theme;
  size: SizeId;
  brand: RenderBrand;
  /** Absolute path of a slide image, or null when it cannot be found. */
  resolveImage: (ref: string) => string | null;
  /** The deck's language. */
  locale?: string;
  /** Ready images by absolute path (cropped later per box). */
  images?: Map<string, Buffer>;
}

export interface SlideIssue {
  slide: number;
  level: "error" | "warning";
  code: string;
  message: string;
}

interface Box {
  width: number;
  height: number;
  locale?: string;
}

interface Frame {
  W: number;
  H: number;
  pad: number;
  top: number;
  bottom: number;
}

export function frameFor(size: SizeId): Frame {
  const { width: W, height: H } = SIZES[size];
  // Where TikTok and Instagram draw their own buttons and captions.
  const top = size === "9:16" ? Math.round(H * 0.11) : Math.round(H * 0.07);
  const bottom = size === "9:16" ? Math.round(H * 0.25) : size === "4:5" ? Math.round(H * 0.12) : Math.round(H * 0.09);
  return { W, H, pad: 84, top, bottom };
}

// ---------- text blocks ----------
interface TextBlock {
  role: FontRole;
  fitted: Fitted;
  color: string;
  line_height: number;
  gap_before: number;
  kind: "title" | "body" | "item" | "meta";
  marker?: string;
  locale?: string;
}

function textStyleFor(style: TextStyle, size: number): Style {
  if (style === "outline") {
    // A stroke outside the letters, as a ring of hard shadows: a real stroke eats into thin letters.
    const r = Math.max(2, Math.round(size * 0.05));
    const rings: string[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      rings.push(`${(Math.cos(a) * r).toFixed(1)}px ${(Math.sin(a) * r).toFixed(1)}px 0 #000000`);
    }
    return { textShadow: rings.join(", ") };
  }
  if (style === "shadow") return { textShadow: `0 ${Math.round(size * 0.04)}px ${Math.round(size * 0.2)}px rgba(0,0,0,0.6)` };
  return {};
}

/** A shaped line (Arabic, Hebrew, Thai, Devanagari) as an SVG image, with the same text style and accent look as other lines. */
function shapedLineEl(line: Line, b: TextBlock, theme: Theme, style: TextStyle, align: "center" | "left"): El {
  const size = b.fitted.size;
  const lineH = Math.round(size * b.line_height);
  const shaped = shapeLine(b.role, line, size, b.locale);
  const primary = pickFont(b.role, "a", b.locale);
  const em = primary?.unitsPerEm ?? 1000;
  const asc = ((primary?.ascender ?? 900) / em) * size;
  const desc = ((primary?.descender ?? -250) / em) * size;
  const baseline = (lineH - (asc - desc)) / 2 + asc;
  const ring = style === "outline" ? Math.max(2, Math.round(size * 0.05)) : 0;
  const boxPad = theme.accent_style === "box" ? Math.round(size * 0.12) : 0;
  const pad = Math.max(ring, boxPad) + (style === "shadow" ? Math.round(size * 0.3) : 0) + 2;
  // Arabic dots and marks reach well above and below the Latin line box: leave room so they are not cut.
  const padY = Math.max(pad, Math.round(size * 0.5));
  const w = Math.ceil(shaped.width) + pad * 2;
  const h = lineH + padY * 2;
  const accent = theme.colors.accent;
  // Glyphs are drawn in font units and scaled down: a stroke width has to be given in font units too.
  const glyph = (g: (typeof shaped.glyphs)[number], stroke = 0) =>
    `<path transform="translate(${(g.x + pad).toFixed(2)} ${(baseline + padY + g.dy).toFixed(2)}) scale(${g.scale.toFixed(5)} ${(-g.scale).toFixed(5)})"${stroke ? ` stroke-width="${(stroke / g.scale).toFixed(1)}"` : ""} d="${g.d}"/>`;
  const fillFor = (isAccent: boolean) =>
    isAccent ? (theme.accent_style === "color" ? accent : theme.accent_style === "box" ? readableOn(accent) : b.color) : b.color;
  const parts: string[] = [];
  if (style === "shadow")
    parts.push(`<defs><filter id="s" x="-20%" y="-50%" width="140%" height="200%"><feDropShadow dx="0" dy="${Math.round(size * 0.04)}" stdDeviation="${Math.round(size * 0.1)}" flood-color="#000" flood-opacity="0.6"/></filter></defs>`);
  const boxes =
    theme.accent_style === "box"
      ? shaped.accentSpans.map((sp) => `<rect x="${sp.x0 + pad - boxPad}" y="${padY}" width="${sp.x1 - sp.x0 + boxPad * 2}" height="${lineH}" rx="${Math.round(size * 0.12)}" fill="${accent}"/>`)
      : theme.accent_style === "underline"
        ? shaped.accentSpans.map((sp) => `<rect x="${sp.x0 + pad}" y="${baseline + padY + size * 0.1}" width="${sp.x1 - sp.x0}" height="${Math.max(3, Math.round(size * 0.08))}" fill="${accent}"/>`)
        : [];
  if (ring) {
    const outlined = shaped.glyphs.filter((g) => !(g.accent && theme.accent_style === "box"));
    parts.push(`<g fill="#000" stroke="#000" stroke-linejoin="round">${outlined.map((g) => glyph(g, ring * 2)).join("")}</g>`);
  }
  parts.push(...boxes);
  for (const isAccent of [false, true]) {
    const gs = shaped.glyphs.filter((g) => g.accent === isAccent);
    if (gs.length) parts.push(`<g fill="${fillFor(isAccent)}">${gs.map((g) => glyph(g)).join("")}</g>`);
  }
  const body = style === "shadow" ? `${parts[0]}<g filter="url(#s)">${parts.slice(1).join("")}</g>` : parts.join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
  const image = el("img", { width: w, height: h, margin: `${-padY}px ${-pad}px` }, undefined, { src: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`, width: w, height: h });
  const justify = align === "center" ? "center" : shaped.rtl ? "flex-end" : "flex-start";
  const row: Style = { justifyContent: justify, alignSelf: "stretch" };
  if (style === "box")
    return div(row, [div({ backgroundColor: theme.colors.card, padding: `0 ${Math.round(size * 0.3)}px`, borderRadius: Math.round(size * 0.2) }, [image])]);
  return div({ ...row, height: lineH, alignItems: "center" }, [image]);
}

function lineEl(line: Line, b: TextBlock, theme: Theme, style: TextStyle, align: "center" | "left"): El {
  if (shaperReady() && COMPLEX.test(line.map((r) => r.text).join(""))) return shapedLineEl(line, b, theme, style, align);
  const size = b.fitted.size;
  const accent = theme.colors.accent;
  const rtl = isRtl(line.map((r) => r.text).join(""));
  const runs = line.map((r) => {
    const s: Style = { whiteSpace: "pre", color: b.color };
    if (r.accent) {
      if (theme.accent_style === "color") s.color = accent;
      else if (theme.accent_style === "underline") {
        s.borderBottom = `${Math.max(3, Math.round(size * 0.08))}px solid ${accent}`;
      } else {
        s.backgroundColor = accent;
        s.color = readableOn(accent);
        s.padding = `0 ${Math.round(size * 0.12)}px`;
        s.borderRadius = Math.round(size * 0.12);
        if (style === "outline") s.textShadow = "none";
      }
    }
    return div(s, r.text);
  });
  const base: Style = {
    fontFamily: fontStack(b.role.family, b.locale),
    fontWeight: b.role.weight,
    fontStyle: b.role.italic ? "italic" : "normal",
    fontSize: size,
    lineHeight: b.line_height,
    letterSpacing: b.role.tracking ? `${b.role.tracking}em` : undefined,
    justifyContent: align === "center" ? "center" : rtl ? "flex-end" : "flex-start",
    // Accent runs are separate boxes: a right-to-left line lays them out from the right.
    flexDirection: rtl ? "row-reverse" : "row",
    ...textStyleFor(style, size),
  };
  if (style === "box") {
    return div({ justifyContent: align === "center" ? "center" : rtl ? "flex-end" : "flex-start" }, [
      div({ ...base, backgroundColor: theme.colors.card, padding: `0 ${Math.round(size * 0.3)}px`, borderRadius: Math.round(size * 0.2) }, runs),
    ]);
  }
  return div(base, runs);
}

function blockEl(b: TextBlock, theme: Theme, style: TextStyle, align: "center" | "left"): El {
  const lines = b.fitted.lines.map((l) => lineEl(l, b, theme, style, align));
  if (b.marker !== undefined) {
    const size = b.fitted.size;
    const rtl = isRtl(b.fitted.lines.map((l) => l.map((r) => r.text).join("")).join(" "));
    const markerStyle: Style = {
      fontFamily: fontStack(b.role.family, b.locale),
      fontWeight: 800,
      fontSize: size,
      lineHeight: b.line_height,
      color: theme.colors.accent,
      width: Math.round(size * 1.3),
      flexShrink: 0,
      ...textStyleFor(style === "box" ? "plain" : style, size),
    };
    const marker =
      b.marker === "•"
        ? div({ width: Math.round(size * 1.3), height: Math.round(size * b.line_height), alignItems: "center", justifyContent: rtl ? "flex-end" : "flex-start", flexShrink: 0 }, [
            div({ width: Math.round(size * 0.32), height: Math.round(size * 0.32), borderRadius: 999, backgroundColor: theme.colors.accent }),
          ])
        : div(markerStyle, b.marker);
    return div({ marginTop: b.gap_before, flexDirection: rtl ? "row-reverse" : "row", alignItems: "flex-start" }, [marker, div({ flexDirection: "column", flexGrow: 1 }, lines)]);
  }
  return div({ marginTop: b.gap_before, flexDirection: "column", alignItems: align === "center" ? "center" : "flex-start" }, lines);
}

/** Body text under this size (on a 1080-wide slide) is hard to read on a phone. */
export const SMALL_TEXT = 38;

const blocksHeight = (blocks: TextBlock[]) => blocks.reduce((h, b) => h + b.gap_before + b.fitted.height, 0);

interface Plan {
  blocks: TextBlock[];
  issues: SlideIssue[];
}

/** Fits a slide's words into the box: the title gets what is left after the smaller text. */
function planText(slide: Slide, index: number, tipNumber: number | undefined, theme: Theme, box: Box, color: string, muted: string, scale: number): Plan {
  const issues: SlideIssue[] = [];
  const blocks: TextBlock[] = [];
  const display = theme.display;
  const body = theme.body;
  const serifish = display.family === "Instrument Serif" || display.family === "Anton";
  const titleLh = display.family === "Anton" ? 1.05 : serifish ? 1.0 : 1.12;
  const bodyLh = 1.3;
  const s = (n: number) => Math.round(n * scale);

  let title = slide.title;
  if (slide.kind === "tip" && title && tipNumber !== undefined) title = `${tipNumber}. ${title}`;
  if (slide.kind === "quote" && title) title = `“${title}”`;

  const fitBody = (text: string, max: number, min: number, height: number, kind: TextBlock["kind"], gap: number, role: FontRole = body, c = color, marker?: string, width = box.width) =>
    ({ role, fitted: fit(role, text, { max, min, width, height, line_height: bodyLh, locale: box.locale }), color: c, line_height: bodyLh, gap_before: gap, kind, marker, locale: box.locale }) as TextBlock;

  // Smaller text first, at a size that reads; the title then takes the rest of the height.
  const lower: TextBlock[] = [];
  if (slide.kind === "list" && slide.items?.length) {
    const n = slide.items.length;
    const perItem = (box.height * (title ? 0.62 : 0.95)) / n - s(20);
    slide.items.forEach((item, i) => {
      const marker = slide.list_style === "number" ? `${i + 1}.` : slide.list_style === "check" ? "✓" : "•";
      const markerWidth = Math.round(s(58) * 1.3);
      const role = { ...body, weight: Math.max(body.weight, 600) };
      lower.push(fitBody(item, s(58), s(32), perItem, "item", i === 0 ? s(title ? 40 : 0) : s(18), role, color, missingChars(body, marker).length ? "•" : marker, box.width - markerWidth));
    });
  }
  if (slide.body) {
    const max = slide.kind === "text" ? s(72) : s(54);
    const min = slide.kind === "text" ? s(36) : s(30);
    lower.push(fitBody(slide.body, max, min, box.height * (title ? 0.42 : 0.95), "body", title || lower.length ? s(28) : 0));
  }
  if (slide.kind === "quote" && slide.author) lower.push(fitBody(`— ${slide.author}`, s(42), s(28), s(140), "meta", s(28), body, muted));

  if (title) {
    const isCover = slide.kind === "cover";
    const max = isCover ? s(display.family === "Anton" ? 150 : display.family === "Instrument Serif" ? 136 : 118) : s(display.family === "Anton" ? 130 : display.family === "Instrument Serif" ? 120 : 100);
    const min = isCover ? s(56) : s(46);
    const room = Math.max(box.height - blocksHeight(lower), box.height * 0.3);
    blocks.push({ role: display, fitted: fit(display, title, { max, min, width: box.width, height: room, line_height: titleLh, locale: box.locale }), color, line_height: titleLh, gap_before: 0, kind: "title", locale: box.locale });
  }
  blocks.push(...lower);

  for (const b of blocks) {
    if (!b.fitted.overflow && (b.kind === "body" || b.kind === "item") && b.fitted.size < SMALL_TEXT)
      issues.push({ slide: index, level: "warning", code: "small-text", message: `slide ${index + 1}: the ${b.kind === "item" ? "list" : "body"} is drawn at ${b.fitted.size}px, small on a phone; cut words so it can be bigger` });
    if (b.fitted.overflow) issues.push({ slide: index, level: "error", code: "text-overflow", message: `slide ${index + 1}: the ${b.kind} does not fit even at the smallest size; shorten it` });
    else if (b.fitted.broke_word) issues.push({ slide: index, level: "warning", code: "word-cut", message: `slide ${index + 1}: a word in the ${b.kind} is too long for one line and is cut` });
  }
  if (blocksHeight(blocks) > box.height + 2)
    issues.push({ slide: index, level: "error", code: "text-overflow", message: `slide ${index + 1}: the text is taller than the slide's safe area; shorten it or split the slide` });
  return { blocks, issues };
}

// ---------- images ----------
async function cropTo(file: Buffer, w: number, h: number, focus?: { x: number; y: number }): Promise<string> {
  return `data:image/jpeg;base64,${(await cropBuffer(file, w, h, focus)).toString("base64")}`;
}

async function cropBuffer(file: Buffer, w: number, h: number, focus?: { x: number; y: number }): Promise<Buffer> {
  const img = sharp(file, { limitInputPixels: 80_000_000 }).rotate();
  const meta = await sharp(await img.toBuffer()).metadata();
  const iw = meta.width ?? w;
  const ih = meta.height ?? h;
  const scale = Math.max(w / iw, h / ih);
  const sw = Math.ceil(iw * scale);
  const sh = Math.ceil(ih * scale);
  const fx = (focus?.x ?? 50) / 100;
  const fy = (focus?.y ?? 50) / 100;
  const left = Math.min(Math.max(0, Math.round(sw * fx - w / 2)), sw - w);
  const top = Math.min(Math.max(0, Math.round(sh * fy - h / 2)), sh - h);
  return sharp(file, { limitInputPixels: 80_000_000 }).rotate().resize(sw, sh).extract({ left, top, width: w, height: h }).jpeg({ quality: 90 }).toBuffer();
}

/**
 * How well white words read over the part of the photo behind them: the photo's brightness there
 * (after the theme's darkening) and how busy it is. Outline and box styles carry their own contrast.
 */
async function photoReadability(photo: Buffer, rects: LineRect[], W: number, H: number, scrim: number, style: TextStyle, index: number): Promise<SlideIssue[]> {
  if (!rects.length || style === "outline" || style === "box") return [];
  const x0 = Math.max(0, Math.min(...rects.map((r) => r.x0)));
  const y0 = Math.max(0, Math.min(...rects.map((r) => r.y0)));
  const x1 = Math.min(W, Math.max(...rects.map((r) => r.x1)));
  const y1 = Math.min(H, Math.max(...rects.map((r) => r.y1)));
  if (x1 - x0 < 8 || y1 - y0 < 8) return [];
  const stats = await sharp(photo).extract({ left: x0, top: y0, width: x1 - x0, height: y1 - y0 }).greyscale().stats();
  const ch = stats.channels[0]!;
  const keep = 1 - scrim;
  const grey = Math.round(ch.mean * keep);
  const hex = `#${grey.toString(16).padStart(2, "0").repeat(3)}`;
  const ratio = 1.05 / (luminance(hex) + 0.05);
  const issues: SlideIssue[] = [];
  if (ratio < 2.6)
    issues.push({ slide: index, level: "warning", code: "photo-contrast", message: `slide ${index + 1}: the photo behind the words is bright (contrast ${ratio.toFixed(1)}:1); use text_style outline or box, move the words (text_position) or the photo (focus), or pick a darker photo` });
  else if (ch.stdev * keep > 72)
    issues.push({ slide: index, level: "warning", code: "busy-photo", message: `slide ${index + 1}: the photo behind the words is busy; the words may be hard to read. Try text_style outline or box, or move them to a calmer part (text_position)` });
  return issues;
}

function readImage(ctx: RenderContext, path: string): Buffer {
  const cached = ctx.images?.get(path);
  if (cached) return cached;
  const buf = readFileSync(path);
  ctx.images?.set(path, buf);
  return buf;
}

async function imageEl(ctx: RenderContext, slide: Slide, w: number, h: number, style: Style = {}): Promise<El | null> {
  if (!slide.image) return null;
  const path = ctx.resolveImage(slide.image);
  if (!path) return null;
  const src = await cropTo(readImage(ctx, path), w, h, slide.focus);
  return el("img", { width: w, height: h, ...style }, undefined, { src, width: w, height: h });
}

async function iconEl(ctx: RenderContext, size: number, theme: Theme): Promise<El> {
  if (ctx.brand.icon && existsSync(ctx.brand.icon)) {
    const src = await cropTo(readImage(ctx, ctx.brand.icon), size * 2, size * 2);
    return el("img", { width: size, height: size, borderRadius: Math.round(size * 0.225) }, undefined, { src, width: size, height: size });
  }
  const initial = (ctx.brand.name ?? "?").trim().charAt(0).toUpperCase() || "?";
  return div(
    { width: size, height: size, borderRadius: Math.round(size * 0.225), backgroundColor: theme.colors.accent, alignItems: "center", justifyContent: "center", color: readableOn(theme.colors.accent), fontFamily: fontStack("Inter"), fontWeight: 700, fontSize: Math.round(size * 0.5) },
    initial,
  );
}

function handleText(ctx: RenderContext): string | undefined {
  const h = ctx.brand.handle?.trim();
  if (!h) return undefined;
  return h.startsWith("@") ? h : `@${h}`;
}

// ---------- layouts ----------
/** Where a line of text ends up on the slide, in pixels: for the readability checks. */
export interface LineRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Laid {
  tree: El;
  issues: SlideIssue[];
  /** Every line of text, where it is drawn. */
  lines?: LineRect[];
}

function lineWidth(b: TextBlock, line: Line): number {
  const text = line.map((r) => r.text).join("");
  return measure(b.role, b.role.uppercase ? upperCase(text, b.locale) : text, b.fitted.size, b.locale);
}

/** The rectangles of all lines of the blocks, laid out from (left, top) in a column `width` wide. */
function lineRects(blocks: TextBlock[], left: number, top: number, width: number, align: "center" | "left"): LineRect[] {
  const out: LineRect[] = [];
  let y = top;
  for (const b of blocks) {
    y += b.gap_before;
    const lh = b.fitted.size * b.line_height;
    const marker = b.marker !== undefined ? Math.round(b.fitted.size * 1.3) : 0;
    for (const line of b.fitted.lines) {
      const w = Math.min(width, lineWidth(b, line) + marker);
      const rtl = isRtl(line.map((r) => r.text).join(""));
      const x0 = align === "center" ? left + (width - w) / 2 : rtl ? left + width - w : left;
      out.push({ x0: Math.round(x0), y0: Math.round(y), x1: Math.round(x0 + w), y1: Math.round(y + lh) });
      y += lh;
    }
  }
  return out;
}

interface SlideArgs {
  deck: Pick<Deck, "full_cover" | "text_style" | "show_handle"> & { series?: Series };
  slide: Slide;
  index: number;
  tipNumber?: number;
  /** Only plan the text (for lint): no images are read. */
  dry?: boolean;
}

async function photoLayout(ctx: RenderContext, a: SlideArgs, f: Frame): Promise<Laid> {
  const t = ctx.theme;
  const style = a.slide.text_style ?? a.deck.text_style ?? t.text_style;
  const align = t.align;
  const width = f.W - f.pad * 2;
  const safe = f.H - f.top - f.bottom;
  const plan = planText(a.slide, a.index, a.tipNumber, t, { width, height: safe - (a.slide.kind === "app" ? BADGE_H : 0), locale: ctx.locale }, style === "box" ? t.colors.fg : "#ffffff", style === "box" ? t.colors.muted : "#f0f0f0", 1);
  const issues = [...plan.issues];
  const children: El[] = [];
  const path = !a.dry && a.slide.image ? ctx.resolveImage(a.slide.image) : null;
  const photo = path ? await cropBuffer(readImage(ctx, path), f.W, f.H, a.slide.focus) : null;
  const img = photo ? el("img", { width: f.W, height: f.H, position: "absolute", left: 0, top: 0 }, undefined, { src: `data:image/jpeg;base64,${photo.toString("base64")}`, width: f.W, height: f.H }) : null;
  if (img) children.push(img);
  else {
    if (a.slide.image && !a.dry) issues.push({ slide: a.index, level: "error", code: "image-missing", message: `slide ${a.index + 1}: image ${a.slide.image} not found` });
    children.push(div({ position: "absolute", left: 0, top: 0, width: f.W, height: f.H, backgroundImage: `linear-gradient(160deg, ${mix(t.colors.bg, t.colors.accent, 0.35)}, ${t.colors.bg})` }));
  }
  if (t.scrim > 0) {
    const a1 = t.scrim;
    const grad = t.align === "left" ? `linear-gradient(180deg, rgba(0,0,0,${(a1 * 0.25).toFixed(2)}) 0%, rgba(0,0,0,${(a1 * 0.6).toFixed(2)}) 45%, rgba(0,0,0,${a1.toFixed(2)}) 100%)` : `linear-gradient(180deg, rgba(0,0,0,${a1.toFixed(2)}), rgba(0,0,0,${a1.toFixed(2)}))`;
    children.push(div({ position: "absolute", left: 0, top: 0, width: f.W, height: f.H, backgroundImage: grad }));
  }
  const h = blocksHeight(plan.blocks) + (a.slide.kind === "app" ? BADGE_H : 0);
  const pos = a.slide.text_position ?? (a.slide.kind === "cover" ? t.cover_position : t.tip_position);
  const top = Math.min(Math.max(f.top, Math.round((f.H * pos) / 100 - h / 2)), f.H - f.bottom - h);
  children.push(
    div(
      { position: "absolute", left: f.pad, top: Math.max(f.top, top), width, flexDirection: "column", alignItems: align === "center" ? "center" : "flex-start" },
      [...plan.blocks.map((b) => blockEl(b, t, style, align)), ...(a.slide.kind === "app" ? [await appBadge(ctx, f, t, "dark")] : [])],
    ),
  );
  if (a.deck.show_handle && handleText(ctx)) children.push(div({ position: "absolute", left: f.pad, top: Math.round(f.top * 0.45), fontFamily: fontStack("Inter"), fontWeight: 600, fontSize: 30, color: "#ffffff", opacity: 0.85, textShadow: "0 2px 8px rgba(0,0,0,0.5)" }, handleText(ctx)!));
  const lines = lineRects(plan.blocks, f.pad, Math.max(f.top, top), width, align);
  if (photo) issues.push(...(await photoReadability(photo, lines, f.W, f.H, t.align === "left" ? t.scrim * 0.6 : t.scrim, style, a.index)));
  return { tree: div({ width: f.W, height: f.H, position: "relative", backgroundColor: t.colors.bg }, children), issues, lines };
}

const BADGE_H = 196;

async function appBadge(ctx: RenderContext, f: Frame, t: Theme, tone: "dark" | "page"): Promise<El> {
  const icon = await iconEl(ctx, 96, t);
  const name = ctx.brand.name ?? "";
  const bg = tone === "dark" ? "rgba(255,255,255,0.94)" : t.colors.card;
  const fg = tone === "dark" ? "#111111" : t.colors.fg;
  return div({ marginTop: 56, alignItems: "center", justifyContent: t.align === "center" ? "center" : "flex-start" }, [
    div({ alignItems: "center", backgroundColor: bg, borderRadius: 36, padding: "20px 34px 20px 20px" }, [icon, div({ marginLeft: 24, fontFamily: fontStack("Inter"), fontWeight: 700, fontSize: 40, color: fg }, name || "Get the app")]),
  ]);
}

async function magazineLayout(ctx: RenderContext, a: SlideArgs, f: Frame): Promise<Laid> {
  const t = ctx.theme;
  const width = f.W - f.pad * 2;
  const issues: SlideIssue[] = [];
  const children: El[] = [];
  const hasImage = !!a.slide.image;
  const header = a.deck.show_handle ? handleText(ctx) ?? ctx.brand.name : undefined;
  if (header) children.push(div({ position: "absolute", left: f.pad, top: Math.round(f.top * 0.55), fontFamily: fontStack("Inter"), fontWeight: 600, fontSize: 30, color: t.colors.muted }, header));

  const missing = () => {
    if (a.slide.image && !a.dry) issues.push({ slide: a.index, level: "error", code: "image-missing", message: `slide ${a.index + 1}: image ${a.slide.image} not found` });
  };

  if (a.slide.kind === "cover" && hasImage && a.deck.full_cover) {
    // A full photo that fades into the page colour, with the title on the fade.
    const img = a.dry ? null : await imageEl(ctx, a.slide, f.W, f.H, { position: "absolute", left: 0, top: 0 });
    if (img) children.unshift(img);
    else missing();
    const textRoom = Math.round((f.H - f.top - f.bottom) * 0.5);
    const plan = planText(a.slide, a.index, a.tipNumber, t, { width, height: textRoom, locale: ctx.locale }, t.colors.fg, t.colors.muted, 1);
    issues.push(...plan.issues);
    const h = blocksHeight(plan.blocks);
    const top = f.H - f.bottom - h;
    const fadeStart = Math.max(0, top - 260);
    children.push(div({ position: "absolute", left: 0, top: fadeStart, width: f.W, height: f.H - fadeStart, backgroundImage: `linear-gradient(180deg, ${t.colors.bg}00 0%, ${t.colors.bg}e6 38%, ${t.colors.bg} 60%)` }));
    children.push(div({ position: "absolute", left: f.pad, top, width, flexDirection: "column" }, plan.blocks.map((b) => blockEl(b, t, "plain", "left"))));
    return { tree: div({ width: f.W, height: f.H, position: "relative", backgroundColor: t.colors.bg }, children), issues, lines: lineRects(plan.blocks, f.pad, top, width, "left") };
  }

  const safeTop = f.top + (header ? 40 : 0);
  const safe = f.H - safeTop - f.bottom;
  const imageHeight = hasImage ? Math.round(safe * (a.slide.kind === "cover" ? 0.56 : 0.5)) : 0;
  const badge = a.slide.kind === "app" ? BADGE_H : 0;
  const textRoom = (hasImage ? safe - imageHeight - 48 : safe) - badge;
  const plan = planText(a.slide, a.index, a.tipNumber, t, { width, height: textRoom, locale: ctx.locale }, t.colors.fg, t.colors.muted, 1);
  issues.push(...plan.issues);
  const h = blocksHeight(plan.blocks) + badge;
  const textTop = hasImage ? safeTop : Math.round(safeTop + Math.max(0, (safe - h) * (a.slide.kind === "cover" ? 0.42 : 0.3)));
  children.push(div({ position: "absolute", left: f.pad, top: textTop, width, flexDirection: "column" }, [...plan.blocks.map((b) => blockEl(b, t, "plain", "left")), ...(badge ? [await appBadge(ctx, f, t, "page")] : [])]));
  if (hasImage) {
    const imgTop = f.H - f.bottom - imageHeight;
    const img = a.dry ? null : await imageEl(ctx, a.slide, width, imageHeight, { borderRadius: 32 });
    if (img) children.push(div({ position: "absolute", left: f.pad, top: imgTop, width, height: imageHeight }, [img]));
    else {
      missing();
      children.push(div({ position: "absolute", left: f.pad, top: imgTop, width, height: imageHeight, borderRadius: 32, backgroundColor: t.colors.card }));
    }
  }
  return { tree: div({ width: f.W, height: f.H, position: "relative", backgroundColor: t.colors.bg }, children), issues, lines: lineRects(plan.blocks, f.pad, textTop, width, "left") };
}

async function plainLayout(ctx: RenderContext, a: SlideArgs, f: Frame): Promise<Laid> {
  const t = ctx.theme;
  const width = f.W - f.pad * 2;
  const issues: SlideIssue[] = [];
  const headerH = 120;
  const safe = f.H - f.top - f.bottom - headerH - 40;
  const hasImage = !!a.slide.image;
  const imageHeight = hasImage ? Math.round(safe * 0.45) : 0;
  const plan = planText(a.slide, a.index, a.tipNumber, t, { width, height: safe - (hasImage ? imageHeight + 40 : 0), locale: ctx.locale }, t.colors.fg, t.colors.muted, 1.08);
  issues.push(...plan.issues);
  const header = div({ alignItems: "center", height: headerH }, [
    await iconEl(ctx, 96, t),
    div({ flexDirection: "column", marginLeft: 26 }, [
      div({ fontFamily: fontStack("Inter"), fontWeight: 700, fontSize: 38, color: t.colors.fg }, ctx.brand.name ?? "Your app"),
      ...(handleText(ctx) ? [div({ fontFamily: fontStack("Inter"), fontWeight: 400, fontSize: 32, color: t.colors.muted }, handleText(ctx)!)] : []),
    ]),
  ]);
  const content: El[] = [header, div({ flexDirection: "column", marginTop: 40 }, plan.blocks.map((b) => blockEl(b, t, "plain", "left")))];
  if (hasImage) {
    const img = a.dry ? null : await imageEl(ctx, a.slide, width, imageHeight, { borderRadius: 28 });
    if (img) content.push(div({ marginTop: 40, width, height: imageHeight }, [img]));
    else if (!a.dry) issues.push({ slide: a.index, level: "error", code: "image-missing", message: `slide ${a.index + 1}: image ${a.slide.image} not found` });
  }
  const total = headerH + 40 + blocksHeight(plan.blocks) + (hasImage ? imageHeight + 40 : 0);
  const top = Math.max(f.top, Math.round(f.top + (f.H - f.top - f.bottom - total) * 0.45));
  return {
    tree: div({ width: f.W, height: f.H, position: "relative", backgroundColor: t.colors.bg }, [div({ position: "absolute", left: f.pad, top, width, flexDirection: "column" }, content)]),
    issues,
    lines: lineRects(plan.blocks, f.pad, top + headerH + 40, width, "left"),
  };
}

/** Screen width / height of a phone screenshot when the real one cannot be read (dry runs). */
const PHONE_ASPECT = 1179 / 2556;

/** A screenshot of the app inside a phone, with the title (and body) above it. */
async function screenshotLayout(ctx: RenderContext, a: SlideArgs, f: Frame): Promise<Laid> {
  const t = ctx.theme;
  const width = f.W - f.pad * 2;
  const safe = f.H - f.top - f.bottom;
  const issues: SlideIssue[] = [];
  const onPhoto = t.design === "photo";
  const fg = onPhoto ? "#ffffff" : t.colors.fg;
  const muted = onPhoto ? "#eeeeee" : t.colors.muted;
  const align: "center" | "left" = t.design === "photo" ? t.align : "left";
  const hasText = !!(a.slide.title || a.slide.body);
  const plan = hasText ? planText(a.slide, a.index, undefined, t, { width, height: Math.round(safe * 0.3), locale: ctx.locale }, fg, muted, 0.9) : { blocks: [], issues: [] };
  issues.push(...plan.issues);
  const textH = blocksHeight(plan.blocks);
  const gap = hasText ? 44 : 0;
  const path = !a.dry && a.slide.image ? ctx.resolveImage(a.slide.image) : null;
  if (a.slide.image && !a.dry && !path) issues.push({ slide: a.index, level: "error", code: "image-missing", message: `slide ${a.index + 1}: image ${a.slide.image} not found` });
  let aspect = PHONE_ASPECT;
  if (path) {
    const m = await sharp(readImage(ctx, path)).metadata();
    if (m.width && m.height) aspect = Math.min(Math.max(m.width / m.height, 0.4), 0.8);
  }
  let outerH = Math.floor(safe - textH - gap);
  const bezel = Math.max(10, Math.round(outerH * 0.018));
  let innerH = outerH - bezel * 2;
  let innerW = Math.round(innerH * aspect);
  if (innerW + bezel * 2 > width) {
    innerW = width - bezel * 2;
    innerH = Math.round(innerW / aspect);
    outerH = innerH + bezel * 2;
  }
  const outerW = innerW + bezel * 2;
  if (innerH < 400) issues.push({ slide: a.index, level: "warning", code: "small-screenshot", message: `slide ${a.index + 1}: the screenshot is small; shorten the text above it` });
  const radius = Math.round(outerW * 0.12);
  const screen = path
    ? el("img", { position: "absolute", left: bezel, top: bezel, width: innerW, height: innerH, borderRadius: Math.max(8, radius - bezel) }, undefined, { src: await cropTo(readImage(ctx, path), innerW, innerH), width: innerW, height: innerH })
    : div({ position: "absolute", left: bezel, top: bezel, width: innerW, height: innerH, borderRadius: Math.max(8, radius - bezel), backgroundColor: mix(t.colors.bg, "#888888", 0.4) });
  const phone = div({ position: "relative", width: outerW, height: outerH, flexShrink: 0, borderRadius: radius, backgroundColor: "#0b0b0c" }, [screen]);
  const top = f.top + Math.max(0, Math.round((safe - textH - gap - outerH) / 2));
  const bg = onPhoto ? div({ position: "absolute", left: 0, top: 0, width: f.W, height: f.H, backgroundImage: `linear-gradient(160deg, ${mix(t.colors.bg, t.colors.accent, 0.35)}, ${t.colors.bg})` }) : null;
  const column = div({ position: "absolute", left: f.pad, top, width, flexDirection: "column", alignItems: align === "center" ? "center" : "flex-start" }, [
    ...plan.blocks.map((b) => blockEl(b, t, onPhoto ? (t.text_style === "box" ? "plain" : t.text_style) : "plain", align)),
    div({ marginTop: gap, width, justifyContent: "center" }, [phone]),
  ]);
  return { tree: div({ width: f.W, height: f.H, position: "relative", backgroundColor: t.colors.bg }, [...(bg ? [bg] : []), column]), issues, lines: lineRects(plan.blocks, f.pad, top, width, align) };
}

/** "Part 2", "Part 2/5" or the series' own label, filled in. */
export function seriesLabel(s: Series): string {
  const fill = (x: string) => x.replace(/\{part\}/g, String(s.part)).replace(/\{of\}/g, s.of ? String(s.of) : "");
  return s.label ? fill(s.label) : `Part ${s.part}${s.of ? `/${s.of}` : ""}`;
}

function seriesPill(ctx: RenderContext, f: Frame, s: Series): El {
  const t = ctx.theme;
  return div(
    { position: "absolute", right: f.pad, top: f.top, backgroundColor: t.colors.accent, color: readableOn(t.colors.accent), borderRadius: 999, padding: "10px 26px", fontFamily: fontStack("Inter"), fontWeight: 700, fontSize: 34 },
    seriesLabel(s),
  );
}

export function tipNumbers(slides: Slide[]): (number | undefined)[] {
  let n = 0;
  return slides.map((s) => (s.kind === "tip" ? (n = s.number ?? n + 1) : undefined));
}

export async function laySlide(ctx: RenderContext, a: SlideArgs): Promise<Laid> {
  const f = frameFor(ctx.size);
  const all = [a.slide.title, a.slide.body, ...(a.slide.items ?? []), a.slide.author, ctx.brand.name, ctx.brand.handle].filter(Boolean).join(" ");
  const failed = await ensureScriptFonts(all, ctx.locale);
  const laid =
    a.slide.kind === "screenshot"
      ? await screenshotLayout(ctx, a, f)
      : ctx.theme.design === "photo"
        ? await photoLayout(ctx, a, f)
        : ctx.theme.design === "magazine"
          ? await magazineLayout(ctx, a, f)
          : await plainLayout(ctx, a, f);
  if (a.deck.series && a.slide.kind === "cover") (laid.tree.props.children as El[]).push(seriesPill(ctx, f, a.deck.series));
  const text = [a.slide.title, a.slide.body, ...(a.slide.items ?? []), a.slide.author].filter(Boolean).map((s) => plainText(s!)).join(" ");
  const roles = [ctx.theme.display, ctx.theme.body];
  const reports = roles.map((r) => glyphReport(r, ctx.theme.display.uppercase && r === ctx.theme.display ? upperCase(text, ctx.locale) : text, ctx.locale));
  const missing = [...new Set(reports.flatMap((r) => r.missing))];
  const fallback = [...new Set(reports.flatMap((r) => r.fallback))];
  if (COMPLEX.test(text) && [...text].some((ch) => /\p{Extended_Pictographic}/u.test(ch)))
    laid.issues.push({ slide: a.index, level: "warning", code: "emoji-shaped", message: `slide ${a.index + 1}: emoji next to Arabic, Hebrew, Thai or Hindi text are not drawn yet; move them to a line of their own or drop them` });
  if (failed.length)
    laid.issues.push({ slide: a.index, level: "error", code: "font-download", message: `slide ${a.index + 1}: the ${failed.map((p) => SCRIPTS[p].label).join(" and ")} font is downloaded once on first use, and that failed (offline?); connect and render again` });
  else if (missing.length)
    laid.issues.push({ slide: a.index, level: "error", code: "missing-glyphs", message: `slide ${a.index + 1}: no font here can draw ${missing.slice(0, 12).join(" ")}; change the text` });
  else if (fallback.length)
    laid.issues.push({ slide: a.index, level: "warning", code: "font-fallback", message: `slide ${a.index + 1}: the theme's font has no ${fallback.slice(0, 12).join(" ")}; those letters are drawn in Inter, a theme with TikTok Sans or Inter looks more even` });
  return laid;
}

// ---------- emoji ----------
function cacheDir(): string {
  const dir = process.env.OPEN_SLIDESHOW_CACHE ?? join(homedir(), ".cache", "open-slideshow");
  mkdirSync(join(dir, "emoji"), { recursive: true });
  return dir;
}

function emojiCode(segment: string): string {
  const cps = [...segment].map((c) => c.codePointAt(0)!.toString(16));
  // Twemoji names drop FE0F unless the sequence has a ZWJ.
  return (segment.includes("‍") ? cps : cps.filter((c) => c !== "fe0f")).join("-");
}

async function loadEmoji(segment: string): Promise<string> {
  const code = emojiCode(segment);
  const file = join(cacheDir(), "emoji", `${code}.svg`);
  if (existsSync(file)) return `data:image/svg+xml;base64,${readFileSync(file).toString("base64")}`;
  if (process.env.OPEN_SLIDESHOW_OFFLINE === "1") return "";
  try {
    const res = await fetch(`https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg/${code}.svg`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return "";
    const svg = Buffer.from(await res.arrayBuffer());
    if (svg.length > 200_000 || !svg.toString("utf8", 0, 200).includes("<svg")) return "";
    writeFileSync(file, svg);
    return `data:image/svg+xml;base64,${svg.toString("base64")}`;
  } catch {
    return "";
  }
}

// ---------- rasterize ----------
export async function rasterize(tree: El, size: SizeId, quality = 90): Promise<Buffer> {
  const { width, height } = SIZES[size];
  const svg = await satori(tree as never, {
    width,
    height,
    fonts: satoriFonts(),
    loadAdditionalAsset: async (code: string, segment: string) => (code === "emoji" ? loadEmoji(segment) : []),
  } as never);
  const png = new Resvg(svg, { fitTo: { mode: "width", value: width }, font: { loadSystemFonts: false } }).render().asPng();
  return sharp(png).jpeg({ quality, mozjpeg: true }).toBuffer();
}

export function themeFor(deck: Pick<Deck, "theme" | "colors">): Theme {
  const base = getTheme(deck.theme);
  if (!base) throw new Error(`unknown theme "${deck.theme}"; run themes_list to see them`);
  return withColors(base, deck.colors);
}

export interface RenderResult {
  files: string[];
  sheet: string;
  /** The sheet with TikTok's buttons and caption drawn over the slides. */
  safe_sheet: string;
  hash: string;
  issues: SlideIssue[];
  /** Where each slide's lines of text landed, as drawn. */
  lines: (LineRect[] | undefined)[];
}

export function renderHash(deck: Deck, ctx: RenderContext): string {
  const h = createHash("sha256");
  h.update(RENDERER_VERSION);
  h.update(JSON.stringify({ size: deck.size, theme: ctx.theme, full_cover: deck.full_cover, text_style: deck.text_style, show_handle: deck.show_handle, slides: deck.slides, brand: { n: ctx.brand.name, h: ctx.brand.handle }, series: deck.series }));
  const images = [...deck.slides.map((s) => s.image), ctx.brand.icon].filter(Boolean) as string[];
  for (const ref of images) {
    const p = ref === ctx.brand.icon ? ref : ctx.resolveImage(ref);
    if (p && existsSync(p)) h.update(createHash("sha256").update(readFileSync(p)).digest("hex"));
    else h.update(`missing:${ref}`);
  }
  return h.digest("hex").slice(0, 16);
}

export async function renderDeck(deck: Deck, ctx: RenderContext, outDir: string): Promise<RenderResult> {
  mkdirSync(outDir, { recursive: true });
  ctx.images ??= new Map();
  const numbers = tipNumbers(deck.slides);
  const files: string[] = [];
  const issues: SlideIssue[] = [];
  const buffers: Buffer[] = [];
  const lines: (LineRect[] | undefined)[] = [];
  for (let i = 0; i < deck.slides.length; i++) {
    const laid = await laySlide(ctx, { deck, slide: deck.slides[i]!, index: i, tipNumber: numbers[i] });
    issues.push(...laid.issues);
    lines.push(laid.lines);
    const jpg = await rasterize(laid.tree, deck.size);
    const name = `${String(i + 1).padStart(2, "0")}.jpg`;
    writeFileSync(join(outDir, name), jpg);
    files.push(name);
    buffers.push(jpg);
  }
  // Renders of slides that no longer exist would be posted by mistake.
  for (const f of readdirSync(outDir)) if (/^\d{2}\.jpg$/.test(f) && !files.includes(f)) unlinkSync(join(outDir, f));
  writeFileSync(join(outDir, "sheet.jpg"), await contactSheet(buffers, deck.size));
  const { safeZoneSlide } = await import("./readability.js");
  writeFileSync(join(outDir, "sheet-safe.jpg"), await contactSheet(await Promise.all(buffers.map((b) => safeZoneSlide(b, deck.size))), deck.size));
  return { files, sheet: "sheet.jpg", safe_sheet: "sheet-safe.jpg", hash: renderHash(deck, ctx), issues, lines };
}

/** All slides side by side in one image, small, for a quick look. */
export async function contactSheet(slides: Buffer[], size: SizeId, columns = Math.min(slides.length, 5), labels?: string[]): Promise<Buffer> {
  const { width, height } = SIZES[size];
  const tw = 300;
  const th = Math.round((height / width) * tw);
  const gap = 16;
  const labelH = labels ? 44 : 0;
  const rows = Math.ceil(slides.length / columns);
  const W = columns * tw + (columns + 1) * gap;
  const H = rows * (th + labelH) + (rows + 1) * gap;
  const composites: { input: Buffer; left: number; top: number }[] = await Promise.all(
    slides.map(async (buf, i) => ({ input: await sharp(buf).resize(tw, th).toBuffer(), left: gap + (i % columns) * (tw + gap), top: gap + Math.floor(i / columns) * (th + labelH + gap) + labelH })),
  );
  if (labels) {
    for (let i = 0; i < labels.length && i < slides.length; i++) {
      const label = await rasterLabel(labels[i]!, tw, labelH);
      composites.push({ input: label, left: gap + (i % columns) * (tw + gap), top: gap + Math.floor(i / columns) * (th + labelH + gap) });
    }
  }
  return sharp({ create: { width: W, height: H, channels: 3, background: "#f2f2f2" } }).composite(composites).jpeg({ quality: 85 }).toBuffer();
}

async function rasterLabel(text: string, w: number, h: number): Promise<Buffer> {
  const svg = await satori(div({ width: w, height: h, alignItems: "center", fontFamily: fontStack("Inter"), fontWeight: 600, fontSize: 22, color: "#222222" }, text) as never, { width: w, height: h, fonts: satoriFonts() } as never);
  return new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng();
}
