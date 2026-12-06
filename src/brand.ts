import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import YAML from "yaml";
import { brandSchema, type Brand, type Settings } from "./schema.js";
import { listDecks, readJson, readJsonl, historyFile, resolveImage, writeAtomic, type HistoryEntry, type Workspace } from "./workspace.js";
import { plainText } from "./text.js";
import { getTheme, THEMES } from "./themes.js";
import { importImageFromUrl } from "./images.js";

/** Phrases that make a slide sound written by a machine. Warnings by default; `strict_phrases` makes them errors. */
export const BANNED_PHRASES = [
  "game-changer",
  "game changer",
  "unlock",
  "unleash",
  "elevate",
  "delve",
  "dive into",
  "deep dive",
  "seamless",
  "seamlessly",
  "revolutionize",
  "revolutionary",
  "supercharge",
  "level up your",
  "in today's fast-paced world",
  "in today's world",
  "look no further",
  "it's not just",
  "here's the thing",
  "let that sink in",
  "the secret sauce",
  "harness the power",
  "transform your life",
  "embark on",
  "journey",
  "tapestry",
  "testament to",
  "boost your productivity",
];

export function bannedPhrases(settings: Settings): string[] {
  const remove = new Set(settings.banned_phrases.remove.map((p) => p.toLowerCase()));
  return [...new Set([...BANNED_PHRASES.filter((p) => !remove.has(p)), ...settings.banned_phrases.add.map((p) => p.toLowerCase())])];
}

export interface AppStoreInfo {
  id: string;
  name: string;
  seller?: string;
  genre?: string;
  description?: string;
  subtitle?: string;
  rating?: number;
  ratings?: number;
  icon_url?: string;
  url?: string;
  fetched_at: string;
}

const appStoreCache = (ws: Workspace) => join(ws.state, "cache", "app-store.json");

/** Apple's public lookup: the store name, description and icon, so the agent writes about the real app. */
export async function fetchAppStore(ws: Workspace, id: string, country = "us"): Promise<AppStoreInfo | null> {
  const cached = readJson<AppStoreInfo | null>(appStoreCache(ws), null);
  if (cached && cached.id === id && Date.now() - Date.parse(cached.fetched_at) < 7 * 86_400_000) return cached;
  try {
    const res = await fetch(`https://itunes.apple.com/lookup?id=${encodeURIComponent(id)}&country=${encodeURIComponent(country)}&entity=software`, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return cached;
    const data = (await res.json()) as { results?: Record<string, unknown>[] };
    const r = data.results?.[0];
    if (!r) return null;
    const info: AppStoreInfo = {
      id,
      name: String(r.trackName ?? ""),
      seller: r.sellerName ? String(r.sellerName) : undefined,
      genre: r.primaryGenreName ? String(r.primaryGenreName) : undefined,
      description: r.description ? String(r.description).slice(0, 4000) : undefined,
      rating: typeof r.averageUserRating === "number" ? Math.round(r.averageUserRating * 10) / 10 : undefined,
      ratings: typeof r.userRatingCount === "number" ? r.userRatingCount : undefined,
      icon_url: r.artworkUrl512 ? String(r.artworkUrl512) : undefined,
      url: r.trackViewUrl ? String(r.trackViewUrl).split("?")[0] : undefined,
      fetched_at: new Date().toISOString(),
    };
    writeAtomic(appStoreCache(ws), JSON.stringify(info, null, 2));
    return info;
  } catch {
    return cached;
  }
}

/** Sets the app icon from the App Store when the brand has none. */
export async function ensureIcon(ws: Workspace, info: AppStoreInfo | null): Promise<string | undefined> {
  const current = ws.settings.brand.icon;
  if (current && resolveImage(ws, current)) return current;
  if (!info?.icon_url) return undefined;
  try {
    const img = await importImageFromUrl(ws, info.icon_url, { source: "app-store", license: "own", note: "app icon" });
    return img.ref;
  } catch {
    return undefined;
  }
}

function readText(file: string, max: number): string | undefined {
  if (!existsSync(file)) return undefined;
  const t = readFileSync(file, "utf8").trim();
  return t.length > max ? `${t.slice(0, max)}\n…(cut)` : t;
}

/** The store listing Spec keeps (appeeky/store/<store>/<locale>.yaml), in the primary locale. */
export function specListing(ws: Workspace, locale = ws.spec?.locales[0]): string | undefined {
  const dir = ws.spec?.store_dir;
  if (!dir || !existsSync(dir) || !locale) return undefined;
  for (const store of ["app-store", "google-play"]) {
    const file = [join(dir, store, `${locale}.yaml`), join(dir, store, `${locale}.yml`)].find((f) => existsSync(f));
    if (!file) continue;
    let data: Record<string, unknown>;
    try {
      data = (YAML.parse(readFileSync(file, "utf8")) ?? {}) as Record<string, unknown>;
    } catch {
      continue;
    }
    const parts: string[] = [];
    for (const key of ["name", "title", "subtitle", "shortDescription", "promotionalText", "description", "fullDescription"]) {
      const v = data[key];
      if (typeof v === "string" && v.trim()) parts.push(`${key}: ${v.trim().slice(0, 1500)}`);
    }
    if (parts.length) return `(${store}, ${locale})\n${parts.join("\n")}`.slice(0, 3500);
  }
  return undefined;
}

export interface UsedHook {
  hook: string;
  deck?: string;
  at?: string;
  views?: number;
  likes?: number;
}

interface SpecPost {
  /** Spec writes the post's words as `text`; older files had `content`. */
  text?: string;
  content?: string;
  createdAt?: string;
  platforms?: { publishedAt?: string; metrics?: Record<string, number> }[];
}

/** Hooks already used, newest first, with how they did when Spec has the numbers. */
export function usedHooks(ws: Workspace, limit = 200): UsedHook[] {
  const seen = new Set<string>();
  const out: UsedHook[] = [];
  const add = (h: UsedHook) => {
    const key = normalizeHook(h.hook);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(h);
  };
  for (const d of listDecks(ws)) {
    const cover = d.deck?.slides.find((s) => s.kind === "cover") ?? d.deck?.slides[0];
    if (cover?.title) add({ hook: plainText(cover.title), deck: d.id, at: d.deck?.published.at(-1)?.at });
  }
  for (const e of readJsonl<HistoryEntry>(historyFile(ws))) add({ hook: e.hook, deck: e.deck, at: e.at });
  if (ws.spec && existsSync(ws.spec.posts_file)) {
    for (const p of readJsonl<SpecPost>(ws.spec.posts_file)) {
      const first = (p.text ?? p.content ?? "").split("\n")[0]?.trim();
      if (!first) continue;
      const m = (k: string) => (p.platforms ?? []).reduce((s, x) => s + (x.metrics?.[k] ?? 0), 0);
      add({ hook: first.slice(0, 160), at: p.platforms?.find((x) => x.publishedAt)?.publishedAt ?? p.createdAt, views: m("views") || m("impressions") || undefined, likes: m("likes") || undefined });
    }
  }
  return out.sort((a, b) => (b.at ?? "").localeCompare(a.at ?? "")).slice(0, limit);
}

export function normalizeHook(h: string): string {
  return plainText(h)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export interface BrandContext {
  mode: Workspace["mode"];
  app: Settings["app"] & { store?: AppStoreInfo | null };
  brand: Brand;
  playbook?: string;
  listing?: string;
  theme: { id: string; name: string; description: string };
  banned_phrases: string[];
  used_hooks: UsedHook[];
  missing: string[];
  questions: string[];
  markdown: string;
}

const QUESTIONS: Record<string, string> = {
  name: "What is the app called?",
  one_liner: "In one sentence, what does the app do for someone?",
  audience: "Who is it for? Describe one real person who loves it.",
  tone: "How should the slides sound: e.g. warm, blunt, nerdy, funny, calm?",
  claims_never: "Is there anything the slides must never claim or promise (medical, money, results)?",
  cta: "When a slide mentions the app, what should it ask people to do (e.g. 'free on the App Store')?",
};

export async function brandContext(ws: Workspace, opts: { offline?: boolean; hooks?: number } = {}): Promise<BrandContext> {
  const s = ws.settings;
  const store = s.app.app_store_id && !opts.offline ? await fetchAppStore(ws, s.app.app_store_id, s.app.country) : s.app.app_store_id ? readJson<AppStoreInfo | null>(appStoreCache(ws), null) : null;
  const brand = brandSchema.parse({ ...s.brand, name: s.brand.name ?? s.app.name ?? store?.name });
  const playbook = ws.spec?.playbook ? readText(ws.spec.playbook, 8000) : undefined;
  const listing = ws.mode === "spec" ? specListing(ws) : undefined;
  const theme = getTheme(s.defaults.theme) ?? THEMES[0]!;
  const missing: string[] = [];
  if (!brand.name) missing.push("name");
  if (!brand.one_liner && !store?.description && !listing && !playbook) missing.push("one_liner");
  if (!brand.audience && !playbook) missing.push("audience");
  if (!brand.tone.length && !playbook) missing.push("tone");
  if (!brand.claims_never.length && !playbook) missing.push("claims_never");
  if (!brand.cta) missing.push("cta");
  const hooks = usedHooks(ws, opts.hooks ?? 200);
  const banned = bannedPhrases(s);

  const md: string[] = [`# Brand: ${brand.name ?? "(unnamed app)"}`, ""];
  md.push(`Workspace: ${ws.mode === "spec" ? "Appeeky Spec repo (brand comes from appeeky/playbook.md)" : "open-slideshow (brand comes from open-slideshow.yaml)"}`);
  if (brand.one_liner) md.push(`What it does: ${brand.one_liner}`);
  if (brand.audience) md.push(`For: ${brand.audience}`);
  if (brand.tone.length) md.push(`Tone: ${brand.tone.join(", ")}`);
  if (brand.handle) md.push(`Handle: ${brand.handle}`);
  if (brand.cta) md.push(`Call to action: ${brand.cta}`);
  if (brand.voice_examples.length) md.push("", "Sounds like:", ...brand.voice_examples.map((v) => `- "${v}"`));
  if (brand.words_to_use.length) md.push(`Words we use: ${brand.words_to_use.join(", ")}`);
  if (brand.words_to_avoid.length) md.push(`Words we never use: ${brand.words_to_avoid.join(", ")}`);
  if (brand.claims_allowed.length) md.push("", "Claims we can make:", ...brand.claims_allowed.map((c) => `- ${c}`));
  if (brand.claims_never.length) md.push("", "Never claim:", ...brand.claims_never.map((c) => `- ${c}`));
  if (brand.notes) md.push("", "Notes:", brand.notes);
  if (store) {
    md.push("", `## App Store (${store.name})`);
    if (store.genre) md.push(`Category: ${store.genre}`);
    if (store.rating) md.push(`Rating: ${store.rating} (${store.ratings ?? 0} ratings)`);
    if (store.url) md.push(`Link: ${store.url}`);
    if (store.description) md.push("", store.description.slice(0, 1500));
  }
  if (playbook) md.push("", "## Playbook (appeeky/playbook.md)", playbook);
  if (listing) md.push("", "## Store listing (appeeky/store)", listing);
  md.push("", `## Default theme: ${theme.name} (${theme.id})`, theme.description);
  md.push("", "## Do not write", banned.join(", "));
  if (ws.spec && ws.spec.locales.length > 1) md.push("", `## Store languages: ${ws.spec.locales.join(", ")}`, "A deck that did well can be translated for each (deck_translate).");
  const { insights } = await import("./results.js");
  const learned = insights(ws);
  if (learned.measured >= 2) md.push("", learned.markdown.replace(/^# /, "## "));
  const { readIdeas } = await import("./ideas.js");
  const fresh = readIdeas(ws).filter((i) => i.status === "new");
  if (fresh.length) md.push("", `## Ideas waiting (${fresh.length}, ideas_list): ${fresh.slice(0, 3).map((i) => `"${i.text}"`).join("; ")}`);
  if (hooks.length) {
    md.push("", `## Hooks already used (${hooks.length}, newest first): do not repeat them or their angle`);
    for (const h of hooks.slice(0, 60)) md.push(`- ${h.hook}${h.views ? ` (${h.views} views${h.likes ? `, ${h.likes} likes` : ""})` : ""}`);
  }
  if (missing.length) {
    md.push("", "## Missing: ask the user before writing slides", ...missing.map((m) => `- ${QUESTIONS[m]}`));
    md.push(ws.mode === "spec" ? "Save the answers in appeeky/playbook.md (Spec) or with brand_set." : "Save the answers with brand_set.");
  }
  return {
    mode: ws.mode,
    app: { ...s.app, store },
    brand,
    playbook,
    listing,
    theme: { id: theme.id, name: theme.name, description: theme.description },
    banned_phrases: banned,
    used_hooks: hooks,
    missing,
    questions: missing.map((m) => QUESTIONS[m]!),
    markdown: md.join("\n"),
  };
}
