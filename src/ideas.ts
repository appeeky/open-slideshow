import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import YAML from "yaml";
import { z } from "zod";
import { normalizeHook, specListing } from "./brand.js";
import { listChannels, listDecks, parseWith, readJsonl, UserError, writeAtomic, type Workspace } from "./workspace.js";

export const ideaSchema = z
  .object({
    id: z.string().min(1).max(64),
    text: z.string().min(1).max(400),
    /** Where it came from: review, comment, listing, playbook, channel, viral, user. */
    source: z.string().min(1).max(40),
    /** The words behind it (a review, a comment), so the slides can stay true to them. */
    evidence: z.string().max(600).optional(),
    status: z.enum(["new", "used", "skipped"]).default("new"),
    deck: z.string().optional(),
    added_at: z.string(),
  })
  .strict();
export type Idea = z.infer<typeof ideaSchema>;
const fileSchema = z.object({ ideas: z.array(ideaSchema).default([]) }).strict();

export const ideasFile = (ws: Workspace) => join(ws.dir, "ideas.yaml");

export function readIdeas(ws: Workspace): Idea[] {
  const f = ideasFile(ws);
  if (!existsSync(f)) return [];
  return parseWith(fileSchema, YAML.parse(readFileSync(f, "utf8")) ?? {}, f).ideas;
}

function saveIdeas(ws: Workspace, ideas: Idea[]) {
  writeAtomic(ideasFile(ws), `# Slideshow ideas: open-slideshow adds them (ideas_collect), you or your agent pick one, it becomes a deck.\n${YAML.stringify({ ideas }, { lineWidth: 0 })}`);
}

const ideaId = (text: string) => createHash("sha256").update(normalizeHook(text)).digest("hex").slice(0, 10);

/** Adds ideas that are not in the queue yet (same words = same idea). Returns the ones added. */
export function addIdeas(ws: Workspace, fresh: Omit<Idea, "id" | "status" | "added_at">[], now = new Date(), max = Infinity): Idea[] {
  const ideas = readIdeas(ws);
  const have = new Set(ideas.map((i) => i.id));
  const added: Idea[] = [];
  for (const f of fresh) {
    if (added.length >= max) break;
    const id = ideaId(f.text);
    if (have.has(id)) continue;
    have.add(id);
    const idea = ideaSchema.parse({ ...f, text: f.text.slice(0, 400), ...(f.evidence ? { evidence: f.evidence.slice(0, 600) } : {}), id, status: "new", added_at: now.toISOString() });
    ideas.push(idea);
    added.push(idea);
  }
  if (added.length) saveIdeas(ws, ideas);
  return added;
}

export function updateIdea(ws: Workspace, id: string, patch: { status?: Idea["status"]; deck?: string }): Idea {
  const ideas = readIdeas(ws);
  const i = ideas.find((x) => x.id === id);
  if (!i) throw new UserError(`no idea ${id}; ideas_list shows them`);
  Object.assign(i, patch);
  saveIdeas(ws, ideas);
  return i;
}

// ---------- collecting ----------

interface ReviewRow {
  rating?: number;
  title?: string;
  body?: string;
  date?: string;
}
interface CommentRow {
  text?: string;
  own?: boolean;
  reply?: boolean;
  at?: string;
}

const clip = (s: string, n = 220) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Reviews Spec pulled: appeeky/reviews/<store>/<YYYY-MM>.jsonl. */
function specReviews(ws: Workspace): ReviewRow[] {
  const dir = ws.spec?.reviews_dir;
  if (!dir || !existsSync(dir)) return [];
  const out: ReviewRow[] = [];
  for (const store of readdirSync(dir)) {
    const sd = join(dir, store);
    if (!/^(app-store|google-play)$/.test(store) || !existsSync(sd)) continue;
    for (const f of readdirSync(sd).filter((f) => /^\d{4}-\d{2}\.jsonl$/.test(f)).sort().reverse().slice(0, 3)) out.push(...readJsonl<ReviewRow>(join(sd, f)));
  }
  return out;
}

/** Recent App Store reviews from Apple's public feed, for a workspace outside Spec. */
async function appStoreReviews(id: string, country: string): Promise<ReviewRow[]> {
  try {
    const res = await fetch(`https://itunes.apple.com/${encodeURIComponent(country)}/rss/customerreviews/id=${encodeURIComponent(id)}/sortBy=mostRecent/json`, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return [];
    const data = (await res.json()) as { feed?: { entry?: { title?: { label?: string }; content?: { label?: string }; "im:rating"?: { label?: string }; updated?: { label?: string } }[] } };
    return (data.feed?.entry ?? []).map((e) => ({ title: e.title?.label, body: e.content?.label, rating: Number(e["im:rating"]?.label ?? 0), date: e.updated?.label }));
  } catch {
    return [];
  }
}

const QUESTION = /\?|\b(how do|how can|does it|can it|is there|what about|why)\b/i;
const COMPLAINT = /\b(cancel|refund|charged|scam|rip ?off|subscription trap|crash(es|ed)?|bug(gy)?|broken|doesn.?t work|waste)\b/i;
const WISH = /\b(wish|please add|would love|need(s)? a|missing|feature request|should have|add an? )\b/i;

/**
 * Turns what the repo and the store already know into slideshow ideas: questions people keep
 * asking, what reviewers love or miss, the listing's own features, playbook wins and channel
 * topics not used yet. Nothing is posted or sent anywhere.
 */
export async function collectIdeas(ws: Workspace, opts: { offline?: boolean; limit?: number } = {}): Promise<{ added: Idea[]; found: number }> {
  const found: Omit<Idea, "id" | "status" | "added_at">[] = [];
  const limit = opts.limit ?? 20;

  const reviews = ws.spec ? specReviews(ws) : ws.settings.app.app_store_id && !opts.offline ? await appStoreReviews(ws.settings.app.app_store_id, ws.settings.app.country) : [];
  for (const r of reviews) {
    const words = `${r.title ?? ""} ${r.body ?? ""}`.trim();
    if (words.length < 25 || COMPLAINT.test(words)) continue;
    // A short title ("Try it!") says nothing; the first sentence of the review does.
    const gist = clip((r.title ?? "").length >= 18 ? r.title! : (r.body ?? r.title ?? "").split(/(?<=[.!?])\s/)[0]!, 90);
    const wish = `${r.title ?? ""}. ${r.body ?? ""}`.split(/(?<=[.!?])\s+/).find((x) => WISH.test(x));
    if (wish) found.push({ text: `Answer a wish from reviews: ${clip(wish.trim(), 110)}`, source: "review", evidence: clip(words, 500) });
    else if ((r.rating ?? 0) >= 5 && words.length > 60) found.push({ text: `What one user loves, told as a story: ${gist}`, source: "review", evidence: clip(words, 500) });
  }

  if (ws.spec?.comments_file && existsSync(ws.spec.comments_file)) {
    for (const c of readJsonl<CommentRow>(ws.spec.comments_file)) {
      if (c.own || c.reply || !c.text || c.text.length < 15 || !QUESTION.test(c.text)) continue;
      found.push({ text: `A slideshow that answers: "${clip(c.text, 120)}"`, source: "comment", evidence: clip(c.text, 500) });
    }
  }

  const listing = ws.mode === "spec" ? specListing(ws) : undefined;
  if (listing) {
    for (const line of listing.split("\n")) {
      const m = line.match(/^\s*[•\-*]\s+(.{8,120})$/);
      if (m) found.push({ text: `Show the feature in use (with a screenshot slide): ${m[1]!.trim()}`, source: "listing", evidence: m[1]!.trim() });
    }
  }

  if (ws.spec?.playbook && existsSync(ws.spec.playbook)) {
    for (const line of readFileSync(ws.spec.playbook, "utf8").split("\n")) {
      if (/→.*\bwon\b/i.test(line)) found.push({ text: `Turn a win into a post: ${clip(line.replace(/^[-*]\s*/, ""), 160)}`, source: "playbook", evidence: clip(line, 500) });
    }
  }

  const usedTopics = new Set(listDecks(ws).map((d) => normalizeHook(d.deck?.topic ?? "")).filter(Boolean));
  for (const c of listChannels(ws)) for (const t of c.channel?.content.topics ?? []) if (!usedTopics.has(normalizeHook(t))) found.push({ text: `${c.id}: ${t}`, source: "channel" });

  // Questions and wishes first: they come from real people.
  const order = ["comment", "review", "listing", "playbook", "channel"];
  found.sort((a, b) => order.indexOf(a.source) - order.indexOf(b.source));
  const added = addIdeas(ws, found, new Date(), limit);
  return { added, found: found.length };
}
