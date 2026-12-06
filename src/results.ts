import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import YAML from "yaml";
import { plainText } from "./text.js";
import type { Deck, Result } from "./schema.js";
import { listDecks, loadDeck, readJsonl, saveDeck, UserError, type Workspace } from "./workspace.js";

/** The numbers a result can carry. */
export const METRICS = ["views", "likes", "comments", "shares", "saves", "reach"] as const;
export type Metric = (typeof METRICS)[number];
export type Metrics = Partial<Record<Metric, number>>;

/** Fetches a post's numbers by its Appeeky post id. */
export type AnalyticsFetcher = (postId: string) => Promise<{ platform: string; analytics: Record<string, unknown> }[]>;

interface SpecPostRow {
  id?: string;
  platforms?: { platform?: string; metrics?: Record<string, number> }[];
}

function pick(m: Record<string, unknown> | undefined): Metrics {
  const out: Metrics = {};
  for (const k of METRICS) {
    const v = m?.[k];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) out[k] = Math.round(v);
  }
  // Instagram counts impressions, not views.
  if (out.views === undefined && typeof m?.impressions === "number") out.views = Math.round(m.impressions as number);
  return out;
}

/** Keeps one result per source and platform: the newest replaces the one before. */
function upsert(deck: Deck, r: Result): Deck {
  const results = deck.results.filter((x) => !(x.source === r.source && (x.platform ?? "") === (r.platform ?? "")));
  return { ...deck, results: [...results, r] };
}

/** The post id Spec gave a draft after `social push`, read back from the draft file. */
function specPostId(ws: Workspace, draftFile: string): string | undefined {
  const file = join(ws.root, draftFile);
  if (!existsSync(file)) return undefined;
  try {
    const d = YAML.parse(readFileSync(file, "utf8")) as { postId?: string };
    return typeof d?.postId === "string" ? d.postId : undefined;
  } catch {
    return undefined;
  }
}

export interface SyncReport {
  updated: { deck: string; source: string; platform?: string; metrics: Metrics }[];
  skipped: { deck: string; why: string }[];
}

/**
 * Brings in how published decks did: from a Spec repo's posts.jsonl (after `appeeky-spec social pull`)
 * for decks sent as Spec drafts, and from Appeeky for decks posted through it. Postiz, Photos and
 * exports have no numbers here: record them with recordResult.
 */
export async function syncResults(ws: Workspace, fetcher?: AnalyticsFetcher, now = new Date()): Promise<SyncReport> {
  const report: SyncReport = { updated: [], skipped: [] };
  const specPosts = ws.spec && existsSync(ws.spec.posts_file) ? readJsonl<SpecPostRow>(ws.spec.posts_file) : [];
  for (const { id, deck } of listDecks(ws)) {
    if (!deck || !deck.published.length) continue;
    let next = deck;
    let touched = false;
    for (const p of deck.published) {
      if (p.provider === "spec-draft" && p.draft_file) {
        const postId = specPostId(ws, p.draft_file);
        if (!postId) {
          report.skipped.push({ deck: id, why: `${p.draft_file} is not sent yet (Spec writes postId after social push)` });
          continue;
        }
        const row = specPosts.find((r) => r.id === postId);
        if (!row) {
          report.skipped.push({ deck: id, why: `post ${postId} is not in posts.jsonl yet; run appeeky-spec social pull` });
          continue;
        }
        for (const pl of row.platforms ?? []) {
          const metrics = pick(pl.metrics);
          if (!Object.keys(metrics).length) continue;
          next = upsert(next, { at: now.toISOString(), source: "spec", platform: pl.platform, ...metrics });
          report.updated.push({ deck: id, source: "spec", platform: pl.platform, metrics });
          touched = true;
        }
      } else if (p.provider === "appeeky" && p.post_id) {
        if (!fetcher) {
          report.skipped.push({ deck: id, why: "posted through Appeeky; set APPEEKY_API_KEY to read its numbers" });
          continue;
        }
        try {
          for (const a of await fetcher(p.post_id)) {
            const metrics = pick(a.analytics);
            if (!Object.keys(metrics).length) continue;
            next = upsert(next, { at: now.toISOString(), source: "appeeky", platform: a.platform, ...metrics });
            report.updated.push({ deck: id, source: "appeeky", platform: a.platform, metrics });
            touched = true;
          }
        } catch (e) {
          report.skipped.push({ deck: id, why: (e as Error).message });
        }
      } else if (p.provider !== "export") {
        if (!deck.results.length) report.skipped.push({ deck: id, why: `posted with ${p.provider}: record its numbers by hand (results_record)` });
      }
    }
    if (touched) saveDeck(ws, next);
  }
  return report;
}

/** Numbers a person read off the app, for posts made with Photos, export or Postiz. */
export function recordResult(ws: Workspace, id: string, metrics: Metrics & { platform?: string }, now = new Date()): Deck {
  const deck = loadDeck(ws, id);
  if (deck.status !== "published" && !deck.published.length)
    throw new UserError(`deck ${id} is not published; numbers belong to a posted deck (publish it with export or photos first, then post it)`);
  const clean = pick(metrics as Record<string, unknown>);
  if (!Object.keys(clean).length) throw new UserError(`give at least one of ${METRICS.join(", ")}`);
  return saveDeck(ws, upsert(deck, { at: now.toISOString(), source: "manual", platform: metrics.platform, ...clean }));
}

// ---------- insights ----------

/** A deck's totals over every platform it went to. */
export function totals(deck: Deck): Metrics & { engagement?: number } {
  const t: Metrics = {};
  for (const r of deck.results) for (const k of METRICS) if (r[k] !== undefined) t[k] = (t[k] ?? 0) + r[k]!;
  const acts = (t.likes ?? 0) + (t.comments ?? 0) + (t.shares ?? 0) + (t.saves ?? 0);
  return { ...t, ...(t.views ? { engagement: acts / t.views } : {}) };
}

export const hookOfDeck = (deck: Deck) => plainText((deck.slides.find((s) => s.kind === "cover") ?? deck.slides[0])?.title ?? "");

/** What a hook is like, in plain words a person can act on. */
export function hookTraits(hook: string): string[] {
  const t: string[] = [];
  const words = hook.split(/\s+/).filter(Boolean).length;
  t.push(words <= 7 ? "short hook (≤7 words)" : words <= 11 ? "medium hook (8–11 words)" : "long hook (12+ words)");
  if (/\d/.test(hook)) t.push("number in the hook");
  if (/\?\s*$/.test(hook)) t.push("question hook");
  if (/^(i|i'm|i've|my|me)\b/i.test(hook)) t.push("first-person hook");
  if (/\byou(r)?\b/i.test(hook)) t.push("speaks to 'you'");
  if (/^pov\b/i.test(hook)) t.push("POV hook");
  if (/\b(stop|never|don't|mistake|wrong)\b/i.test(hook)) t.push("warning hook");
  return t;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

function postedAt(deck: Deck): string | undefined {
  const p = deck.published.at(-1);
  return p?.scheduled_for ?? p?.at;
}

export interface Group {
  by: string;
  value: string;
  decks: number;
  median_views: number;
  median_engagement?: number;
  /** Median views compared with all measured decks: 1.5 is 50% above. */
  lift: number;
}

export interface Experiment {
  id: string;
  variants: { deck: string; variant?: string; hook: string; views?: number; engagement?: number }[];
  winner?: string;
  verdict: string;
}

export interface Insights {
  measured: number;
  median_views: number;
  top: { deck: string; hook: string; views: number; engagement?: number }[];
  groups: Group[];
  experiments: Experiment[];
  repost_candidates: { deck: string; hook: string; views: number; posted: string }[];
  markdown: string;
}

/** Views a variant needs before a hook test can call a winner. */
export const MIN_TEST_VIEWS = 300;

export function experimentVerdict(variants: Experiment["variants"]): { winner?: string; verdict: string } {
  const measured = variants.filter((v) => v.views !== undefined);
  if (measured.length < variants.length) return { verdict: `waiting for numbers (${measured.length} of ${variants.length} variants measured)` };
  const sorted = [...measured].sort((a, b) => b.views! - a.views!);
  const [first, second] = sorted;
  if (!first || !second) return { verdict: "needs at least two variants" };
  if (second.views! < MIN_TEST_VIEWS) return { verdict: `too early: every variant needs ${MIN_TEST_VIEWS}+ views` };
  if (first.views! < second.views! * 1.2) return { verdict: `no clear winner (${first.views} vs ${second.views} views); the hooks did about the same` };
  return { winner: first.deck, verdict: `${first.deck} wins with ${Math.round((first.views! / second.views! - 1) * 100)}% more views: "${first.hook}"` };
}

export function insights(ws: Workspace, now = new Date(), opts: { repost_after_days?: number } = {}): Insights {
  const decks = listDecks(ws)
    .map((d) => d.deck)
    .filter((d): d is Deck => !!d);
  const measured = decks.filter((d) => totals(d).views !== undefined);
  const views = measured.map((d) => totals(d).views!);
  const base = views.length ? median(views) : 0;

  const buckets = new Map<string, Deck[]>();
  const put = (by: string, value: string | undefined, d: Deck) => {
    if (!value) return;
    const key = `${by}\u0000${value}`;
    buckets.set(key, [...(buckets.get(key) ?? []), d]);
  };
  for (const d of measured) {
    // Hook test variants share everything but the cover: count their design once (variant a).
    if (!d.variant || d.variant === "a") {
      put("template", d.template, d);
      put("theme", d.theme, d);
      put("slides", d.slides.length <= 5 ? "5 or fewer slides" : d.slides.length <= 8 ? "6–8 slides" : "9+ slides", d);
      put("size", d.size, d);
      put("channel", d.channel, d);
      if (d.slides.some((s) => s.kind === "screenshot")) put("slides", "shows an app screenshot", d);
    }
    for (const t of hookTraits(hookOfDeck(d))) put("hook", t, d);
    const at = postedAt(d);
    if (at) {
      const h = new Date(at).getUTCHours();
      put("time (UTC)", h < 12 ? "morning (before 12 UTC)" : h < 18 ? "afternoon (12–18 UTC)" : "evening (after 18 UTC)", d);
    }
  }
  const groups: Group[] = [...buckets.entries()]
    .filter(([, ds]) => ds.length >= 2)
    .map(([key, ds]) => {
      const [by, value] = key.split("\u0000") as [string, string];
      const v = ds.map((d) => totals(d).views!);
      const e = ds.map((d) => totals(d).engagement).filter((x): x is number => x !== undefined);
      const mv = median(v);
      return { by, value, decks: ds.length, median_views: Math.round(mv), ...(e.length ? { median_engagement: Math.round(median(e) * 1000) / 1000 } : {}), lift: base ? Math.round((mv / base) * 100) / 100 : 1 };
    })
    .sort((a, b) => b.lift - a.lift);

  const top = [...measured]
    .sort((a, b) => totals(b).views! - totals(a).views!)
    .slice(0, 5)
    .map((d) => ({ deck: d.id, hook: hookOfDeck(d), views: totals(d).views!, ...(totals(d).engagement !== undefined ? { engagement: Math.round(totals(d).engagement! * 1000) / 1000 } : {}) }));

  const byExperiment = new Map<string, Deck[]>();
  for (const d of decks) if (d.experiment) byExperiment.set(d.experiment, [...(byExperiment.get(d.experiment) ?? []), d]);
  const experiments: Experiment[] = [...byExperiment.entries()].map(([id, ds]) => {
    const variants = ds
      .sort((a, b) => (a.variant ?? "").localeCompare(b.variant ?? ""))
      .map((d) => ({ deck: d.id, variant: d.variant, hook: hookOfDeck(d), views: totals(d).views, engagement: totals(d).engagement }));
    return { id, variants, ...experimentVerdict(variants) };
  });

  const after = (opts.repost_after_days ?? 30) * 86_400_000;
  const reposted = new Set(decks.map((d) => d.repost_of).filter(Boolean));
  const repost_candidates = measured
    .filter((d) => !reposted.has(d.id) && !d.repost_of && totals(d).views! >= base && postedAt(d) && now.getTime() - Date.parse(postedAt(d)!) >= after)
    .sort((a, b) => totals(b).views! - totals(a).views!)
    .slice(0, 5)
    .map((d) => ({ deck: d.id, hook: hookOfDeck(d), views: totals(d).views!, posted: postedAt(d)! }));

  return { measured: measured.length, median_views: Math.round(base), top, groups, experiments, repost_candidates, markdown: insightsMarkdown(measured.length, base, top, groups, experiments, repost_candidates) };
}

function insightsMarkdown(n: number, base: number, top: Insights["top"], groups: Group[], experiments: Experiment[], reposts: Insights["repost_candidates"]): string {
  if (!n && !experiments.length) return "No results yet. After posting, run results_sync (Appeeky or Spec) or results_record (numbers read off the app).";
  const md: string[] = [`# What worked (${n} measured deck${n === 1 ? "" : "s"}, median ${Math.round(base)} views)`];
  if (top.length) md.push("", "## Best decks", ...top.map((t) => `- ${t.views} views${t.engagement !== undefined ? `, ${(t.engagement * 100).toFixed(1)}% engagement` : ""}: "${t.hook}" (${t.deck})`));
  const strong = groups.filter((g) => g.lift >= 1.2).slice(0, 6);
  const weak = groups.filter((g) => g.lift <= 0.8).slice(-4);
  if (strong.length) md.push("", "## Do more of", ...strong.map((g) => `- ${g.by}: ${g.value}: ${g.lift}× the median (${g.decks} decks)`));
  if (weak.length) md.push("", "## Do less of", ...weak.map((g) => `- ${g.by}: ${g.value}: ${g.lift}× the median (${g.decks} decks)`));
  if (n < 6) md.push("", `Only ${n} measured deck${n === 1 ? "" : "s"}: treat these as hints, not rules.`);
  if (experiments.length) md.push("", "## Hook tests", ...experiments.map((e) => `- ${e.id}: ${e.verdict}`));
  if (reposts.length) md.push("", "## Worth posting again (with a new hook, deck_repost)", ...reposts.map((r) => `- "${r.hook}" (${r.deck}, ${r.views} views, posted ${r.posted.slice(0, 10)})`));
  return md.join("\n");
}
