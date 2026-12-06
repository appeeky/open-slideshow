import { laySlide, tipNumbers, themeFor, type RenderContext, type SlideIssue } from "./render.js";
import { bannedPhrases, normalizeHook, usedHooks } from "./brand.js";
import { markupError, plainText } from "./text.js";
import { contrast, getTheme } from "./themes.js";
import { followsTemplate, getTemplate, shapeText, TEMPLATES } from "./templates.js";
import { imageMeta, needsAttribution, licenseKnown } from "./images.js";
import { tiktokIssues } from "./readability.js";
import { resolveImage, type Workspace } from "./workspace.js";
import type { Deck } from "./schema.js";

export const LIMITS = {
  tiktok: { photos: 35, title: 90, caption: 4000, hashtags: 30 },
  instagram: { photos: 20, caption: 2200, hashtags: 30 },
};

export interface LintIssue {
  level: "error" | "warning";
  code: string;
  message: string;
  slide?: number;
}

export interface LintResult {
  ok: boolean;
  errors: LintIssue[];
  warnings: LintIssue[];
}

export function platformsOf(deck: Deck): Set<"tiktok" | "instagram"> {
  const out = new Set<"tiktok" | "instagram">();
  for (const a of deck.accounts) {
    const s = a.toLowerCase();
    if (s.includes("tiktok")) out.add("tiktok");
    if (s.includes("instagram") || s.startsWith("ig:")) out.add("instagram");
  }
  return out;
}

export function captionText(deck: Deck): string {
  const tags = deck.hashtags.map((h) => `#${h}`).join(" ");
  return [deck.caption.trim(), tags].filter(Boolean).join("\n\n");
}

export function renderContext(ws: Workspace, deck: Deck): RenderContext {
  const brand = ws.settings.brand;
  return {
    theme: themeFor({ theme: deck.theme, colors: deck.colors ?? brand.colors }),
    size: deck.size,
    brand: { name: brand.name ?? ws.settings.app.name, handle: brand.handle, icon: brand.icon ? resolveImage(ws, brand.icon) ?? undefined : undefined },
    resolveImage: (ref) => resolveImage(ws, ref),
    locale: deck.language,
  };
}

const findPhrase = (text: string, phrase: string) => new RegExp(`(^|[^\\p{L}\\p{N}])${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}\\p{N}]|$)`, "iu").test(text);

export interface LintOptions {
  platforms?: ("tiktok" | "instagram")[];
  /** Checks before posting: an image whose license is unknown becomes an error. */
  publishing?: boolean;
}

export async function lintDeck(ws: Workspace, deck: Deck, opts: LintOptions = {}): Promise<LintResult> {
  const issues: LintIssue[] = [];
  const add = (level: LintIssue["level"], code: string, message: string, slide?: number) => issues.push({ level, code, message, ...(slide === undefined ? {} : { slide }) });

  const theme = getTheme(deck.theme);
  if (!theme) {
    add("error", "unknown-theme", `unknown theme "${deck.theme}"`);
    return finish(issues);
  }
  const platforms = new Set([...platformsOf(deck), ...(opts.platforms ?? [])]);
  const n = deck.slides.length;

  // Structure
  if (deck.slides[0]?.kind !== "cover") add("warning", "no-cover", "the first slide is the hook: make it a cover slide");
  if (deck.slides.filter((s) => s.kind === "cover").length > 1) add("warning", "many-covers", "more than one cover slide");
  if (n < 3) add("warning", "short", `only ${n} slide${n === 1 ? "" : "s"}: slideshows with 5–8 slides keep people swiping`);
  if (n > 12) add("warning", "long", `${n} slides: past 10–12 most people stop swiping`);
  if (platforms.has("instagram") && n > LIMITS.instagram.photos) add("error", "ig-too-many", `Instagram takes at most ${LIMITS.instagram.photos} images; this deck has ${n}`);
  if (platforms.has("instagram") && n < 2) add("error", "ig-too-few", "an Instagram carousel needs at least 2 images");
  if (platforms.has("tiktok") && n > LIMITS.tiktok.photos) add("error", "tiktok-too-many", `TikTok takes at most ${LIMITS.tiktok.photos} photos`);
  if (platforms.has("instagram") && deck.size === "9:16") add("warning", "ig-916", "Instagram crops 9:16 carousel images to 4:5 in the feed; use 4:5 for Instagram");

  // Template
  if (deck.template) {
    const t = getTemplate(deck.template);
    if (!t) add("error", "unknown-template", `unknown template "${deck.template}"; one of ${TEMPLATES.map((x) => x.id).join(", ")}`);
    else if (!followsTemplate(t, deck.slides.map((s) => s.kind)))
      add("warning", "template-shape", `the slides do not follow the ${t.id} template: ${shapeText(t)}. This deck: ${deck.slides.map((s) => s.kind).join(" → ")}`);
  }

  // Words
  const banned = bannedPhrases(ws.settings);
  const brand = ws.settings.brand;
  const all: string[] = [];
  deck.slides.forEach((s, i) => {
    const texts = [s.title, s.body, ...(s.items ?? []), s.author].filter((t): t is string => !!t);
    if (!texts.length && s.kind !== "screenshot") add("error", "empty-slide", `slide ${i + 1} has no text`, i);
    if (s.kind === "screenshot" && !s.image) add("error", "screenshot-empty", `slide ${i + 1} is a screenshot slide without the screenshot (image; app_screenshots finds them)`, i);
    for (const t of texts) {
      const err = markupError(t);
      if (err) add("error", "markup", `slide ${i + 1}: ${err}`, i);
    }
    if (s.kind === "list" && !s.items?.length) add("error", "list-empty", `slide ${i + 1} is a list without items`, i);
    if (s.kind === "quote" && !s.title) add("error", "quote-empty", `slide ${i + 1} is a quote without the quote (title)`, i);
    if (s.kind === "cover" && !s.title) add("error", "cover-empty", `slide ${i + 1} is a cover without a title (the hook)`, i);
    const words = texts.map(plainText).join(" ").split(/\s+/).filter(Boolean).length;
    if (words > 45) add("warning", "wordy", `slide ${i + 1} has ${words} words; people read slides in about 2 seconds, keep it under 35`, i);
    if (s.kind === "cover" && s.title && plainText(s.title).split(/\s+/).length > 14) add("warning", "long-hook", `the hook has ${plainText(s.title).split(/\s+/).length} words; the best hooks are under 10`, i);
    all.push(...texts.map(plainText));
    if (s.image) {
      const p = resolveImage(ws, s.image);
      if (!p) add("error", "image-missing", `slide ${i + 1}: image "${s.image}" is not in this workspace (import it with image_import)`, i);
    } else if (s.kind === "screenshot") {
      /* checked above */
    } else if (theme.design === "photo" || (s.kind === "cover" && theme.design === "magazine" && deck.full_cover)) {
      add("warning", "no-image", `slide ${i + 1} has no image; the ${theme.name} theme looks best with a photo on every slide`, i);
    }
    if (s.kind === "app" && !brand.icon) add("warning", "no-icon", `slide ${i + 1} shows the app but the brand has no icon (brand_set icon, or set the App Store id)`, i);
  });
  const text = [...all, deck.caption].join("\n");
  for (const p of banned) if (findPhrase(text, p)) add(ws.settings.strict_phrases ? "error" : "warning", "banned-phrase", `"${p}" sounds machine-written; say it plainly`);
  for (const w of brand.words_to_avoid) if (findPhrase(text, w.toLowerCase())) add("error", "brand-word", `the brand never says "${w}"`);
  for (const c of brand.claims_never) {
    const key = c.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").trim();
    if (key.split(" ").length <= 4 && findPhrase(text, key)) add("error", "brand-claim", `the brand never claims "${c}"`);
  }
  if (/\b(lorem ipsum|todo|tbd|xxx)\b/i.test(text) || /\[[^\]]{1,30}\]/.test(text)) add("error", "placeholder", "placeholder text left in the deck");

  // Hooks already used
  const cover = deck.slides.find((s) => s.kind === "cover");
  if (cover?.title) {
    const key = normalizeHook(cover.title);
    const dup = usedHooks(ws, 500).find((h) => h.deck !== deck.id && normalizeHook(h.hook) === key);
    if (dup) add("warning", "repeat-hook", `this hook was used before${dup.deck ? ` in ${dup.deck}` : ""}: "${dup.hook}"`);
  }

  // Caption and hashtags
  const caption = captionText(deck);
  if (!deck.caption.trim()) add("warning", "no-caption", "no caption");
  if (platforms.has("instagram") && caption.length > LIMITS.instagram.caption) add("error", "ig-caption", `Instagram captions are at most ${LIMITS.instagram.caption} characters; this one is ${caption.length}`);
  if (caption.length > LIMITS.tiktok.caption) add("error", "caption-long", `caption is ${caption.length} characters; TikTok takes ${LIMITS.tiktok.caption}`);
  if (deck.hashtags.length > 8) add("warning", "many-hashtags", `${deck.hashtags.length} hashtags; 3–5 relevant ones work better`);
  if (new Set(deck.hashtags.map((h) => h.toLowerCase())).size !== deck.hashtags.length) add("warning", "dup-hashtags", "the same hashtag twice");
  if (/#[\p{L}\p{N}_]+/u.test(deck.caption) && deck.hashtags.length) add("warning", "hashtags-twice", "hashtags are in the caption and in hashtags; they would be posted twice");
  if (deck.tiktok?.cover_index !== undefined && deck.tiktok.cover_index >= n) add("error", "cover-index", `tiktok.cover_index ${deck.tiktok.cover_index} is past the last slide`);

  // Colours
  const colors = deck.colors ?? brand.colors;
  if (colors && theme.design !== "photo") {
    const c = contrast(colors.fg, colors.bg);
    if (c < 4.5) add(c < 3 ? "error" : "warning", "contrast", `text colour on background has contrast ${c.toFixed(1)}:1; it needs 4.5:1 to read on a phone`);
    if (theme.accent_style === "color" && contrast(colors.accent, colors.bg) < 3) add("warning", "accent-contrast", "the accent colour is hard to see on the background");
  }

  // Images we may not have the right to post
  deck.slides.forEach((s, i) => {
    if (!s.image) return;
    const m = imageMeta(ws, s.image);
    if (m && !licenseKnown(m))
      add(opts.publishing ? "error" : "warning", "license-unknown", `slide ${i + 1}: nobody has said the image ${s.image} may be posted (license unknown); if the user owns it or has the rights, record it with image_license, otherwise pick another`, i);
  });

  // Images that need credit
  const credits = deck.slides.map((s) => (s.image ? imageMeta(ws, s.image) : null)).filter(needsAttribution);
  if (credits.length && !/photo|credit|cc by|📷/i.test(deck.caption)) add("warning", "attribution", `${credits.length} image(s) are CC BY: credit the authors (credits.txt is written on export; add a credit to the caption)`);

  // Layout: fit every slide exactly as the renderer will.
  const ctx = renderContext(ws, deck);
  const nums = tipNumbers(deck.slides);
  const layoutIssues: SlideIssue[] = [];
  for (let i = 0; i < n; i++) {
    try {
      const laid = await laySlide(ctx, { deck, slide: deck.slides[i]!, index: i, tipNumber: nums[i], dry: true });
      layoutIssues.push(...laid.issues);
      if (platforms.has("tiktok")) layoutIssues.push(...tiktokIssues(laid.lines, deck.size, i));
    } catch (e) {
      add("error", "layout", `slide ${i + 1}: ${(e as Error).message}`, i);
    }
  }
  for (const li of layoutIssues) if (!issues.some((x) => x.code === li.code && x.slide === li.slide)) add(li.level, li.code, li.message, li.slide);

  return finish(issues);
}

function finish(issues: LintIssue[]): LintResult {
  const errors = issues.filter((i) => i.level === "error");
  return { ok: errors.length === 0, errors, warnings: issues.filter((i) => i.level === "warning") };
}
