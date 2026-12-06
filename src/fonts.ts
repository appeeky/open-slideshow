import { readFileSync, existsSync, mkdirSync, writeFileSync, renameSync } from "node:fs";
import { homedir } from "node:os";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import opentype from "opentype.js";
import type { FontFamily, FontRole } from "./themes.js";
import { COMPLEX, initShaper, shaperReady, shapedWidth } from "./shape.js";

const require = createRequire(import.meta.url);

interface FamilySpec {
  pkg: string;
  prefix: string;
  weights: number[];
  subsets: string[];
  styles: ("normal" | "italic")[];
}

/** Latin, Cyrillic, Greek and Vietnamese fonts are OFL and ship inside the package. */
const FAMILIES: Record<FontFamily, FamilySpec> = {
  "TikTok Sans": { pkg: "tiktok-sans", prefix: "tiktok-sans", weights: [500, 600, 700, 800], subsets: ["latin", "latin-ext", "cyrillic", "cyrillic-ext", "greek", "vietnamese"], styles: ["normal"] },
  Inter: { pkg: "inter", prefix: "inter", weights: [400, 600, 700], subsets: ["latin", "latin-ext", "cyrillic", "cyrillic-ext", "greek", "vietnamese"], styles: ["normal"] },
  Anton: { pkg: "anton", prefix: "anton", weights: [400], subsets: ["latin", "latin-ext", "vietnamese"], styles: ["normal"] },
  "Instrument Serif": { pkg: "instrument-serif", prefix: "instrument-serif", weights: [400], subsets: ["latin", "latin-ext"], styles: ["normal", "italic"] },
};

export interface SatoriFont {
  name: string;
  data: Buffer;
  weight: 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900;
  style: "normal" | "italic";
}

interface LoadedFace {
  family: FontFamily;
  weight: number;
  style: "normal" | "italic";
  subset: string;
  data: Buffer;
  font: opentype.Font;
}

let faces: LoadedFace[] | null = null;
const fontData = new WeakMap<opentype.Font, { key: string; data: Buffer }>();

/** The file bytes behind a parsed font, for the shaper. */
export const fontBytes = (f: opentype.Font) => fontData.get(f);

function filesDir(pkg: string): string {
  return join(dirname(require.resolve(`@fontsource/${pkg}`)), "files");
}

function loadFaces(): LoadedFace[] {
  if (faces) return faces;
  const out: LoadedFace[] = [];
  for (const [family, spec] of Object.entries(FAMILIES) as [FontFamily, FamilySpec][]) {
    const dir = filesDir(spec.pkg);
    for (const weight of spec.weights)
      for (const style of spec.styles)
        for (const subset of spec.subsets) {
          const file = join(dir, `${spec.prefix}-${subset}-${weight}-${style}.woff`);
          if (!existsSync(file)) continue;
          const data = readFileSync(file);
          const font = opentype.parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
          fontData.set(font, { key: file, data });
          out.push({ family, weight, style, subset, data, font });
        }
  }
  faces = out;
  return out;
}

const faceName = (family: FontFamily, subset: string) => (subset === "latin" ? family : `${family} ${subset}`);

let fontList: SatoriFont[] | null = null;

/** All faces, for satori. Satori does not fall back between faces of one name, so every subset gets its own name. The same array is kept between calls so satori can cache the parsed fonts. */
export function satoriFonts(): SatoriFont[] {
  fontList ??= [
    ...loadFaces().map((f) => ({ name: faceName(f.family, f.subset), data: f.data, weight: f.weight as SatoriFont["weight"], style: f.style })),
    ...scriptFaces.map((f) => ({ name: SCRIPTS[f.pack].name, data: f.data, weight: f.weight as SatoriFont["weight"], style: "normal" as const })),
  ];
  return fontList;
}

/** The CSS font-family list: the family's subsets, Inter's for letters it lacks, then any loaded script fonts (in the deck language's order). */
export function fontStack(family: FontFamily, locale?: string): string {
  const names = (fam: FontFamily) => FAMILIES[fam].subsets.map((sub) => `"${faceName(fam, sub)}"`);
  const scripts = orderedPacks(locale)
    .filter((p) => scriptFaces.some((f) => f.pack === p))
    .map((p) => `"${SCRIPTS[p].name}"`);
  return [...names(family), ...(family === "Inter" ? [] : names("Inter")), ...scripts].join(", ");
}

// ---------- fonts for other scripts, downloaded once when a deck needs them ----------
export type Pack = "jp" | "sc" | "tc" | "kr" | "ar" | "he" | "th" | "hi";

export const SCRIPTS: Record<Pack, { pkg: string; version: string; subset: string; name: string; label: string }> = {
  jp: { pkg: "noto-sans-jp", version: "5.3.1", subset: "japanese", name: "Noto Sans JP", label: "Japanese" },
  sc: { pkg: "noto-sans-sc", version: "5.3.1", subset: "chinese-simplified", name: "Noto Sans SC", label: "Simplified Chinese" },
  tc: { pkg: "noto-sans-tc", version: "5.3.1", subset: "chinese-traditional", name: "Noto Sans TC", label: "Traditional Chinese" },
  kr: { pkg: "noto-sans-kr", version: "5.3.1", subset: "korean", name: "Noto Sans KR", label: "Korean" },
  ar: { pkg: "noto-sans-arabic", version: "5.3.0", subset: "arabic", name: "Noto Sans Arabic", label: "Arabic" },
  he: { pkg: "noto-sans-hebrew", version: "5.3.0", subset: "hebrew", name: "Noto Sans Hebrew", label: "Hebrew" },
  th: { pkg: "noto-sans-thai", version: "5.3.0", subset: "thai", name: "Noto Sans Thai", label: "Thai" },
  hi: { pkg: "noto-sans-devanagari", version: "5.3.0", subset: "devanagari", name: "Noto Sans Devanagari", label: "Devanagari (Hindi, Marathi, Nepali)" },
};
const SCRIPT_WEIGHTS = [400, 700];

interface ScriptFace {
  pack: Pack;
  weight: number;
  data: Buffer;
  font: opentype.Font;
}
const scriptFaces: ScriptFace[] = [];

/** Han characters are drawn differently in Japan, China, Taiwan and Korea: the deck's language picks the font. */
function hanPack(locale: string | undefined, text: string): Pack {
  const l = (locale ?? "").toLowerCase();
  if (l.startsWith("ja")) return "jp";
  if (/^zh-(tw|hk|mo|hant)/.test(l)) return "tc";
  if (l.startsWith("zh")) return "sc";
  if (l.startsWith("ko")) return "kr";
  if (/[\u3040-\u30ff]/u.test(text)) return "jp";
  return "sc";
}

export function orderedPacks(locale?: string): Pack[] {
  const first = hanPack(locale, "");
  return [first, ...(["jp", "sc", "tc", "kr", "ar", "he", "th", "hi"] as Pack[]).filter((p) => p !== first)];
}

/** The script fonts a text needs. */
export function packsFor(text: string, locale?: string): Pack[] {
  const need = new Set<Pack>();
  if (/[\u3040-\u30ff]/u.test(text)) need.add("jp");
  if (/\p{Script=Hangul}/u.test(text)) need.add("kr");
  if (/\p{Script=Han}/u.test(text)) need.add(hanPack(locale, text));
  if (/\p{Script=Arabic}/u.test(text)) need.add("ar");
  if (/\p{Script=Hebrew}/u.test(text)) need.add("he");
  if (/\p{Script=Thai}/u.test(text)) need.add("th");
  if (/\p{Script=Devanagari}/u.test(text)) need.add("hi");
  return [...need];
}

function fontCache(): string {
  return join(process.env.OPEN_SLIDESHOW_CACHE ?? join(homedir(), ".cache", "open-slideshow"), "fonts");
}

function parseFont(data: Buffer): opentype.Font {
  return opentype.parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
}

async function fetchFace(pack: Pack, weight: number): Promise<Buffer> {
  const s = SCRIPTS[pack];
  const file = join(fontCache(), `${s.pkg}-${s.version}-${s.subset}-${weight}.woff`);
  if (existsSync(file)) return readFileSync(file);
  if (process.env.OPEN_SLIDESHOW_OFFLINE === "1") throw new Error("offline");
  const res = await fetch(`https://cdn.jsdelivr.net/fontsource/fonts/${s.pkg}@${s.version}/${s.subset}-${weight}-normal.woff`, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = Buffer.from(await res.arrayBuffer());
  if (data.length > 15_000_000 || data.toString("latin1", 0, 4) !== "wOFF") throw new Error("not a font file");
  parseFont(data); // throws on a broken file, before it is cached
  mkdirSync(fontCache(), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, file);
  return data;
}

/**
 * Loads (downloading once, then from the cache) the fonts a text needs.
 * Returns the scripts that could not be loaded, e.g. offline on first use.
 */
export async function ensureScriptFonts(text: string, locale?: string): Promise<Pack[]> {
  const failed: Pack[] = [];
  if (COMPLEX.test(text)) await initShaper();
  for (const pack of packsFor(text, locale)) {
    if (scriptFaces.some((f) => f.pack === pack)) continue;
    try {
      const loaded = await Promise.all(SCRIPT_WEIGHTS.map(async (weight) => ({ pack, weight, data: await fetchFace(pack, weight) })));
      for (const l of loaded) {
        const font = parseFont(l.data);
        fontData.set(font, { key: `${SCRIPTS[pack].pkg}-${l.weight}`, data: l.data });
        scriptFaces.push({ ...l, font });
      }
      fontList = null;
      glyphCache.clear();
    } catch {
      failed.push(pack);
    }
  }
  return failed;
}

/** The font that draws `ch` for a role: the role's own, Inter, then the script fonts. */
export function pickFont(role: FontRole, ch: string, locale?: string): opentype.Font | null {
  return fontForChar(role, ch) ?? fontForChar(fallbackRole(role), ch) ?? scriptFontFor(ch, scriptWeight(role), locale);
}

/** Anton is a heavy face at weight 400: other scripts beside it take the bold cut. */
const scriptWeight = (role: FontRole) => (role.family === "Anton" ? 700 : role.weight);

function scriptFontFor(ch: string, weight: number, locale?: string): opentype.Font | null {
  for (const pack of orderedPacks(locale)) {
    const faces = scriptFaces.filter((f) => f.pack === pack);
    if (!faces.length) continue;
    const face = faces.reduce((best, f) => (Math.abs(f.weight - weight) < Math.abs(best.weight - weight) ? f : best));
    if (face.font.charToGlyphIndex(ch) > 0) return face.font;
  }
  return null;
}

function facesFor(role: FontRole): LoadedFace[] {
  const all = loadFaces().filter((f) => f.family === role.family && f.style === (role.italic ? "italic" : "normal"));
  const weights = [...new Set(all.map((f) => f.weight))];
  const weight = weights.reduce((best, w) => (Math.abs(w - role.weight) < Math.abs(best - role.weight) ? w : best), weights[0] ?? 400);
  return all.filter((f) => f.weight === weight);
}

const glyphCache = new Map<string, opentype.Font | null>();
function fontForChar(role: FontRole, ch: string): opentype.Font | null {
  const key = `${role.family}|${role.weight}|${role.italic ? 1 : 0}|${ch}`;
  if (glyphCache.has(key)) return glyphCache.get(key)!;
  const found = facesFor(role).find((f) => f.font.charToGlyphIndex(ch) > 0)?.font ?? null;
  glyphCache.set(key, found);
  return found;
}

const fallbackRole = (role: FontRole): FontRole => ({ family: "Inter", weight: role.weight });
const invisible = (ch: string) => ch === "\u200d" || ch === "\ufe0f";

/** Characters no font here can draw. Whitespace and emoji are not counted: emoji are drawn as images. */
export function missingChars(role: FontRole, text: string, locale?: string): string[] {
  return glyphReport(role, text, locale).missing;
}

/** `fallback`: drawn in Inter because the theme's font lacks them. `missing`: no font here can draw them. */
export function glyphReport(role: FontRole, text: string, locale?: string): { fallback: string[]; missing: string[] } {
  const fallback = new Set<string>();
  const missing = new Set<string>();
  for (const ch of text) {
    if (/\s/u.test(ch) || isEmoji(ch) || invisible(ch)) continue;
    if (fontForChar(role, ch)) continue;
    if (fontForChar(fallbackRole(role), ch)) fallback.add(ch);
    else if (!scriptFontFor(ch, scriptWeight(role), locale)) missing.add(ch);
  }
  return { fallback: [...fallback], missing: [...missing] };
}

export function isEmoji(ch: string): boolean {
  return /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(ch);
}

/** Width of `text` in px at `size`, the way satori lays it out (advances plus letter spacing). */
export function measure(role: FontRole, text: string, size: number, locale?: string): number {
  let width = 0;
  const tracking = (role.tracking ?? 0) * size;
  // Joined letters are narrower than the letters alone: measure them as the shaper draws them.
  if (COMPLEX.test(text) && shaperReady()) return shapedWidth(role, text, size, locale);
  for (const ch of text) {
    if (isEmoji(ch)) {
      width += size * 1.15;
    } else if (ch === "‍" || ch === "️") {
      continue;
    } else {
      // A letter no font has (e.g. its font could not be downloaded) gets an average width.
      const font = pickFont(role, ch, locale);
      width += font ? (font.getAdvanceWidth(ch, size, { kerning: false }) || size * 0.3) : size * 0.6;
    }
    width += tracking;
  }
  return width;
}
