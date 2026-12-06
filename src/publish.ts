import { execFile } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { promisify } from "node:util";
import YAML from "yaml";
import { freshRenders } from "./decks.js";
import { captionText, lintDeck, platformsOf } from "./lint.js";
import { imageMeta } from "./images.js";
import { plainText } from "./text.js";
import type { Deck, TikTokOptions } from "./schema.js";
import { appendHistory, isInside, loadDeck, rendersDir, saveDeck, UserError, writeAtomic, type Workspace } from "./workspace.js";

const run = promisify(execFile);

export const APPEEKY_API_URL = "https://api.appeeky.com/v1";
/** Postiz Cloud. A self-hosted Postiz is https://<your-domain>/api/public/v1, set in POSTIZ_API_URL. */
export const POSTIZ_API_URL = "https://api.postiz.com/public/v1";
const PRIVACY = { public: "PUBLIC_TO_EVERYONE", friends: "MUTUAL_FOLLOW_FRIENDS", followers: "FOLLOWER_OF_CREATOR", only_me: "SELF_ONLY" } as const;
const DISCLOSURE = { none: "none", own_brand: "brand_organic", paid_partnership: "brand_content" } as const;

export type Provider = "export" | "photos" | "appeeky" | "postiz" | "spec-draft";

export interface PublishOptions {
  provider: Provider;
  /** Nothing leaves the machine and no file outside the deck is written without it. */
  confirm?: boolean;
  /** Publish again even though this exact render was published before. */
  again?: boolean;
  out?: string;
  /** Override the deck's `when`. */
  when?: string;
  accounts?: string[];
}

export interface PublishResult {
  provider: Provider;
  done: boolean;
  preview: Record<string, unknown>;
  message: string;
  files?: string[];
  post_id?: string;
  draft_file?: string;
}

function credits(ws: Workspace, deck: Deck): string {
  const lines: string[] = [];
  deck.slides.forEach((s, i) => {
    if (!s.image) return;
    const m = imageMeta(ws, s.image);
    if (!m || m.source === "local" || m.license === "own") return;
    lines.push(`Slide ${i + 1}: ${m.attribution ?? `${m.author ?? "unknown author"} (${m.source}, ${m.license})`}${m.landing_url ? ` ${m.landing_url}` : ""}`);
  });
  return lines.join("\n");
}

function whenOf(deck: Deck, o: PublishOptions): string | undefined {
  const when = o.when ?? deck.when;
  if (!when) return undefined;
  const t = Date.parse(when);
  if (Number.isNaN(t)) throw new UserError(`"${when}" is not a date and time; use ISO, e.g. 2026-12-08T18:30:00+03:00`);
  if (t < Date.now() + 60_000) throw new UserError(`${when} is in the past (or less than a minute away); pick a later time or leave it out to post now`);
  if (!/[zZ]|[+-]\d\d:?\d\d$/.test(when)) throw new UserError(`"${when}" has no time zone; add one, e.g. +03:00 or Z`);
  return new Date(t).toISOString();
}

export function tiktokExtra(deck: Deck, t: TikTokOptions | undefined): Record<string, unknown> {
  const cover = deck.slides.find((s) => s.kind === "cover") ?? deck.slides[0];
  const title = cover?.title ? plainText(cover.title).slice(0, 90) : undefined;
  const out: Record<string, unknown> = {
    privacyLevel: t?.privacy ? PRIVACY[t.privacy] : undefined,
    commercialContentType: t?.disclosure ? DISCLOSURE[t.disclosure] : undefined,
    draft: t?.inbox_draft,
    autoAddMusic: t?.auto_music,
    allowComment: t?.comments,
    title,
    photoCoverIndex: t?.cover_index,
  };
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}

function alreadyPublished(deck: Deck, provider: Provider, hash: string) {
  return deck.published.find((p) => p.provider === provider && p.render_hash === hash && (p.post_id || p.draft_file));
}

export async function publishDeck(ws: Workspace, id: string, o: PublishOptions): Promise<PublishResult> {
  let deck = loadDeck(ws, id);
  const manifest = freshRenders(ws, deck);
  const lint = await lintDeck(ws, deck, { publishing: o.provider !== "export" });
  if (!lint.ok && o.provider !== "export") throw new UserError(`fix these first:\n${lint.errors.map((e) => `- ${e.message}`).join("\n")}`);
  const files = manifest.files.map((f) => join(rendersDir(ws, id), f));
  const caption = captionText(deck);
  const credit = credits(ws, deck);

  if (o.provider === "export") {
    const out = o.out ?? join(ws.dir, "exports", id);
    const preview = { folder: out, images: files.length, caption_chars: caption.length };
    if (!o.confirm) return { provider: "export", done: false, preview, message: `would copy ${files.length} images, caption.txt and credits.txt to ${out}; call again with confirm` };
    mkdirSync(out, { recursive: true });
    const written = manifest.files.map((f) => {
      copyFileSync(join(rendersDir(ws, id), f), join(out, f));
      return join(out, f);
    });
    writeAtomic(join(out, "caption.txt"), `${caption}\n`);
    if (credit) writeAtomic(join(out, "credits.txt"), `${credit}\n`);
    return { provider: "export", done: true, preview, files: written, message: `exported to ${out}` };
  }

  if (o.provider === "photos") {
    if (process.platform !== "darwin") throw new UserError("adding to Photos works on macOS only; use export");
    const album = `open-slideshow ${id}`;
    if (!o.confirm) return { provider: "photos", done: false, preview: { album, images: files.length }, message: `would add ${files.length} images to the Photos album "${album}"; call again with confirm` };
    // The files become aliases before Photos is told anything: inside the tell block Photos itself would try to
    // read the POSIX file and fail (-1728).
    const script = [
      "on run argv",
      "set albumName to item 1 of argv",
      "set theFiles to {}",
      "repeat with i from 2 to count of argv",
      "set end of theFiles to (POSIX file (item i of argv)) as alias",
      "end repeat",
      'tell application "Photos"',
      "if not (exists album albumName) then make new album named albumName",
      "import theFiles into album albumName skip check duplicates true",
      "end tell",
      "end run",
    ].join("\n");
    try {
      await run("osascript", ["-e", script, album, ...files], { timeout: 120_000 });
    } catch (e) {
      const why = String((e as { stderr?: string }).stderr ?? (e as Error).message).trim().split("\n").pop() ?? "";
      if (/-1743|not authori[sz]ed|not allowed/i.test(why)) throw new UserError("Photos did not allow it: allow your terminal (or agent app) under System Settings → Privacy & Security → Automation → Photos, then try again");
      throw new UserError(`could not add the images to Photos: ${why}`);
    }
    return { provider: "photos", done: true, preview: { album }, message: `added to Photos album "${album}"; open TikTok on your phone and pick them, the caption is in the deck` };
  }

  if (o.provider === "spec-draft" && ws.mode !== "spec") throw new UserError("spec-draft works inside an Appeeky Spec repo; here use appeeky or export");
  const prev = alreadyPublished(deck, o.provider, manifest.hash);
  if (prev && !o.again) throw new UserError(`this exact deck was already ${o.provider === "spec-draft" ? `drafted (${prev.draft_file})` : `sent (post ${prev.post_id})`} at ${prev.at}; pass again to do it twice`);
  const when = whenOf(deck, o);
  const accounts = o.accounts ?? deck.accounts;
  if (!accounts.length) throw new UserError("no accounts: set the deck's accounts, e.g. [\"tiktok\"] or [\"instagram:@yourhandle\"]");

  if (o.provider === "spec-draft") {
    if (ws.mode !== "spec" || !ws.spec) throw new UserError("spec-draft works inside an Appeeky Spec repo; here use appeeky or export");
    const file = join(ws.spec.drafts_dir, `${id}.yaml`);
    if (existsSync(file)) {
      const existing = YAML.parse(readFileSync(file, "utf8")) as { status?: string } | null;
      if (existing?.status === "sent") throw new UserError(`${relative(ws.root, file)} was already sent by Spec; make a new deck`);
      if (!o.again) throw new UserError(`${relative(ws.root, file)} already exists; pass again to replace it`);
    }
    const draft: Record<string, unknown> = {
      accounts,
      text: caption,
      ...(when ? { when } : {}),
      media: files.map((f) => relative(ws.root, f).split("\\").join("/")),
      ...(platformsOf({ ...deck, accounts }).has("tiktok") || accounts.some((a) => a.includes("tiktok")) ? { tiktok: { ...deck.tiktok, title: tiktokExtra(deck, deck.tiktok).title } } : {}),
      why: `open-slideshow deck ${id}${deck.topic ? `: ${deck.topic}` : ""}${credit ? `\nImage credits:\n${credit}` : ""}`,
      status: "draft",
    };
    for (const [k, v] of Object.entries((draft.tiktok as Record<string, unknown>) ?? {})) if (v === undefined) delete (draft.tiktok as Record<string, unknown>)[k];
    const preview = { file: relative(ws.root, file), ...draft };
    if (!o.confirm) return { provider: "spec-draft", done: false, preview, message: `would write ${relative(ws.root, file)}; Spec sends it with \`appeeky-spec social push\` after review. Call again with confirm` };
    if (!isInside(ws.root, file)) throw new UserError("draft path escapes the repo");
    writeAtomic(file, YAML.stringify(draft, { lineWidth: 0 }));
    deck = { ...deck, status: "published", published: [...deck.published, { provider: "spec-draft", at: new Date().toISOString(), render_hash: manifest.hash, draft_file: relative(ws.root, file), ...(when ? { scheduled_for: when } : {}) }] };
    saveDeck(ws, deck);
    appendHistory(ws, { deck: id, channel: deck.channel, hook: hookOf(deck), topic: deck.topic, at: new Date().toISOString(), provider: "spec-draft", scheduled_for: when });
    return { provider: "spec-draft", done: true, preview, draft_file: relative(ws.root, file), message: `wrote ${relative(ws.root, file)}; open a pull request, and \`appeeky-spec social push\` sends it after merge` };
  }

  // appeeky or postiz: the user's own key, the service's public API.
  const provider = o.provider;
  const service = provider === "postiz" ? "Postiz" : "Appeeky";
  const api = provider === "postiz" ? new PostizClient() : new AppeekyClient();
  const resolved = resolveAccounts(accounts, await api.accounts(), service);
  if (resolved.problems.length) throw new UserError(resolved.problems.join("\n"));
  const ids = resolved.accounts.map((a) => a.id);
  const tiktok = resolved.accounts.some((a) => a.platform.toLowerCase() === "tiktok");
  const instagram = resolved.accounts.some((a) => a.platform.toLowerCase() === "instagram");
  if (instagram) {
    const ig = await lintDeck(ws, deck, { platforms: ["instagram"] });
    if (!ig.ok) throw new UserError(`for Instagram, fix:\n${ig.errors.map((e) => `- ${e.message}`).join("\n")}`);
  }
  const extra = tiktok ? { tiktok: tiktokExtra(deck, deck.tiktok) } : undefined;
  const preview = { accounts: resolved.accounts.map((a) => `${a.platform} ${a.name}`), images: files.length, caption, scheduled_for: when ?? "now", ...(extra ? { extra } : {}) };
  if (!o.confirm) return { provider, done: false, preview, message: `would ${when ? `schedule for ${when}` : "post now"} through ${service} to ${preview.accounts.join(", ")}. Show this to the user and call again with confirm only after they say yes` };

  // Resume uploads after a failure: keep what went up.
  const record = deck.published.find((p) => p.provider === provider && p.render_hash === manifest.hash && !p.post_id) ?? { provider, at: new Date().toISOString(), render_hash: manifest.hash, media: {} as Record<string, string> };
  if (!deck.published.includes(record as never)) deck.published.push(record as never);
  record.media ??= {};
  for (const f of manifest.files) {
    if (record.media[f]) continue;
    record.media[f] = await api.upload(join(rendersDir(ws, id), f));
    saveDeck(ws, deck);
  }
  const media = manifest.files.map((f) => record.media![f]!);
  const post =
    api instanceof PostizClient
      ? await api.createPost(postizBody(deck, resolved.accounts, caption, media, when))
      : await api.createPost({ content: caption, account_ids: ids, media_ids: media, ...(when ? { scheduled_for: when } : {}), ...(extra ? { extra } : {}) });
  record.post_id = post;
  record.at = new Date().toISOString();
  if (when) record.scheduled_for = when;
  deck.status = "published";
  saveDeck(ws, deck);
  appendHistory(ws, { deck: id, channel: deck.channel, hook: hookOf(deck), topic: deck.topic, at: record.at, provider, post_id: post, scheduled_for: when });
  return { provider, done: true, preview, post_id: post, message: when ? `scheduled for ${when} in ${service} (post ${post})` : `sent through ${service} (post ${post})` };
}

export function hookOf(deck: Deck): string {
  const cover = deck.slides.find((s) => s.kind === "cover") ?? deck.slides[0];
  return plainText(cover?.title ?? cover?.body ?? deck.id);
}

// ---------- Appeeky public API ----------
export interface Account {
  id: string;
  platform: string;
  name: string;
  active: boolean;
  problem?: string;
  /** The service's own name for the platform, when it differs (Postiz: instagram-standalone). */
  kind?: string;
}

export interface ViralPost {
  id: string;
  url: string;
  kind: "slideshow" | "video";
  caption: string;
  hashtags: string[];
  images: string[];
  slideCount: number | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  engagement: number | null;
  publishedAt: string | null;
  music: string | null;
  creator: { handle: string; name: string; followers: number | null; url: string };
}

export class AppeekyClient {
  private key: string;
  private base: string;
  constructor(key = process.env.APPEEKY_API_KEY, base = process.env.APPEEKY_API_URL ?? APPEEKY_API_URL) {
    if (!key) throw new UserError("set APPEEKY_API_KEY (your key from appeeky.com) to post through Appeeky; without it, use export or photos");
    this.key = key;
    this.base = base.replace(/\/$/, "");
  }

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(`${this.base}${path}`, { ...init, headers: { "x-api-key": this.key, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(60_000) });
    const text = await res.text();
    let body: { data?: T; error?: { message?: string; code?: string } | string; message?: string } = {};
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      /* not JSON */
    }
    if (!res.ok) {
      const msg = typeof body.error === "string" ? body.error : body.error?.message ?? body.message ?? `HTTP ${res.status}`;
      if (res.status === 401 || res.status === 403) throw new UserError(`Appeeky refused the key: ${msg}`);
      if (res.status === 402) throw new UserError(`Appeeky: ${msg} (check your plan or balance)`);
      throw new UserError(`Appeeky ${path}: ${msg}`);
    }
    return (body.data ?? (body as unknown)) as T;
  }

  /** The most liked TikTok posts for a topic (one search from the Appeeky balance). */
  async viral(query: string, opts: { kind?: string; since?: string; limit?: number } = {}): Promise<{ posts: ViralPost[] }> {
    const q = new URLSearchParams({ q: query, kind: opts.kind ?? "slideshow", since: opts.since ?? "quarter", limit: String(opts.limit ?? 20) });
    return this.call<{ posts: ViralPost[] }>(`/viral/search?${q}`);
  }

  async accounts(): Promise<Account[]> {
    const rows = await this.call<{ id: string; platform: string; displayName?: string | null; platformUserId?: string | null; isActive?: boolean | null; needsReconnect?: boolean | null }[]>("/connect/social/accounts");
    return (rows ?? []).map((r) => {
      const problem = r.needsReconnect ? "needs reconnecting" : r.isActive === false ? "turned off" : undefined;
      return { id: r.id, platform: r.platform, name: r.displayName || r.platformUserId || r.platform, active: !problem, ...(problem ? { problem } : {}) };
    });
  }

  /** How a post did on each platform it went to. */
  async analytics(postId: string): Promise<{ platform: string; analytics: Record<string, unknown> }[]> {
    const data = await this.call<{ analytics?: { platform: string; analytics: Record<string, unknown> }[] }>(`/social/posts/${encodeURIComponent(postId)}/analytics`);
    return data?.analytics ?? [];
  }

  async upload(file: string): Promise<string> {
    const form = new FormData();
    form.append("file", new Blob([readFileSync(file)], { type: "image/jpeg" }), file.split("/").pop());
    const asset = await this.call<{ id?: string; asset?: { id: string } }>("/social/media/upload", { method: "POST", body: form });
    const id = asset.id ?? asset.asset?.id;
    if (!id) throw new UserError("Appeeky did not return a media id for the upload");
    return id;
  }

  async createPost(body: Record<string, unknown>): Promise<string> {
    const post = await this.call<{ id?: string; post?: { id: string } }>("/social/posts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const id = post.id ?? post.post?.id;
    if (!id) throw new UserError("Appeeky did not return a post id");
    return id;
  }
}

// ---------- Postiz public API ----------

/**
 * Postiz, the open-source scheduler, cloud or self-hosted. Its channels are "integrations"; the
 * slideshow goes up as images, then one request schedules it on every chosen channel. The key is
 * the user's own, from Postiz settings; nothing else is sent.
 */
export class PostizClient {
  private key: string;
  private base: string;
  constructor(key = process.env.POSTIZ_API_KEY, base = process.env.POSTIZ_API_URL ?? POSTIZ_API_URL) {
    if (!key) throw new UserError("set POSTIZ_API_KEY (Postiz: Settings → Public API) to post through Postiz; for a self-hosted Postiz also set POSTIZ_API_URL to https://<your-domain>/api/public/v1");
    this.key = key;
    this.base = base.replace(/\/$/, "");
  }

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(`${this.base}${path}`, { ...init, headers: { Authorization: this.key, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(60_000) });
    const text = await res.text();
    let body: unknown = {};
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      /* not JSON */
    }
    if (!res.ok) {
      const b = body as { message?: string | string[]; error?: string };
      const msg = (Array.isArray(b.message) ? b.message.join("; ") : b.message) ?? b.error ?? `HTTP ${res.status}`;
      if (res.status === 401 || res.status === 403) throw new UserError(`Postiz refused the key: ${msg}`);
      if (res.status === 429) throw new UserError("Postiz: too many posts this hour (its public API allows a limited number per hour); try again later");
      throw new UserError(`Postiz ${path}: ${msg}`);
    }
    return body as T;
  }

  async accounts(): Promise<Account[]> {
    const rows = await this.call<{ id: string; name?: string; identifier: string; profile?: string | null; disabled?: boolean; refreshNeeded?: boolean }[]>("/integrations");
    return (rows ?? []).map((r) => {
      // instagram and instagram-standalone are both Instagram to people; the kind is kept for the settings.
      const platform = r.identifier.startsWith("instagram") ? "instagram" : r.identifier;
      const problem = r.refreshNeeded ? "needs reconnecting" : r.disabled ? "turned off" : undefined;
      const name = r.profile ? `@${r.profile.replace(/^@/, "")}` : r.name || r.identifier;
      return { id: r.id, platform, name, active: !problem, kind: r.identifier, ...(problem ? { problem } : {}) };
    });
  }

  /** Returns the uploaded image as JSON {id, path}, which is what a Postiz post refers to. */
  async upload(file: string): Promise<string> {
    const form = new FormData();
    form.append("file", new Blob([readFileSync(file)], { type: "image/jpeg" }), file.split("/").pop());
    const up = await this.call<{ id?: string; path?: string }>("/upload", { method: "POST", body: form });
    if (!up.id || !up.path) throw new UserError("Postiz did not return the uploaded image");
    return JSON.stringify({ id: up.id, path: up.path });
  }

  async createPost(body: Record<string, unknown>): Promise<string> {
    const rows = await this.call<{ postId?: string }[]>("/posts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const ids = (Array.isArray(rows) ? rows : []).map((r) => r.postId).filter(Boolean);
    if (!ids.length) throw new UserError("Postiz did not return a post id");
    return ids.join(",");
  }
}

/** One Postiz request: the same slides and caption on every channel, with each platform's settings. */
export function postizBody(deck: Deck, accounts: Account[], caption: string, media: string[], when: string | undefined): Record<string, unknown> {
  const image = media.map((m) => JSON.parse(m) as { id: string; path: string });
  const t = deck.tiktok;
  return {
    type: when ? "schedule" : "now",
    date: when ?? new Date().toISOString(),
    shortLink: false,
    tags: [],
    posts: accounts.map((a) => ({
      integration: { id: a.id },
      value: [{ content: caption, image }],
      settings:
        a.platform.toLowerCase() === "tiktok"
          ? {
              __type: "tiktok",
              title: tiktokExtra(deck, t).title ?? "",
              privacy_level: t?.privacy ? PRIVACY[t.privacy] : "PUBLIC_TO_EVERYONE",
              duet: false,
              stitch: false,
              comment: t?.comments ?? true,
              autoAddMusic: t?.auto_music ? "yes" : "no",
              brand_content_toggle: t?.disclosure === "paid_partnership",
              brand_organic_toggle: t?.disclosure === "own_brand",
              content_posting_method: t?.inbox_draft ? "UPLOAD" : "DIRECT_POST",
            }
          : { __type: a.kind ?? "instagram", post_type: "post" },
    })),
  };
}

const handles = (a: Account) => {
  const n = a.name.toLowerCase();
  return [n, ...(n.match(/@[\w.]+/g) ?? []), n.startsWith("@") ? n : `@${n}`];
};

/** Account names as people write them: `tiktok`, `tiktok:all`, `@handle`, `instagram:@handle`, or an id. */
export function resolveAccounts(refs: string[], all: Account[], service = "Appeeky"): { accounts: Account[]; problems: string[] } {
  const found: Account[] = [];
  const problems: string[] = [];
  for (const raw of refs) {
    const ref = raw.trim().toLowerCase();
    const colon = ref.indexOf(":");
    const platform = colon > 0 ? ref.slice(0, colon) : undefined;
    const who = colon > 0 ? ref.slice(colon + 1).trim() : ref;
    let match: Account[];
    const byId = all.filter((a) => a.id.toLowerCase() === who);
    if (byId.length) match = byId;
    else if (platform && who === "all") match = all.filter((a) => a.platform.toLowerCase() === platform);
    else if (!platform && all.some((a) => a.platform.toLowerCase() === who)) {
      match = all.filter((a) => a.platform.toLowerCase() === who);
      if (match.filter((a) => a.active).length > 1) {
        problems.push(`"${raw}": you have ${match.length} ${who} accounts (${match.map((a) => a.name).join(", ")}); name one, e.g. ${who}:@handle, or ${who}:all`);
        continue;
      }
    } else match = all.filter((a) => (!platform || a.platform.toLowerCase() === platform) && handles(a).includes(who.startsWith("@") ? who : who));
    if (!match.length) {
      problems.push(`"${raw}": no connected account matches; connected: ${all.map((a) => `${a.platform}:${a.name}`).join(", ") || `none (connect one in ${service})`}`);
      continue;
    }
    for (const a of match) {
      if (!a.active) problems.push(`${a.platform} ${a.name} ${a.problem}; reconnect it in ${service}`);
      else if (!found.includes(a)) found.push(a);
    }
  }
  for (const a of found) if (!["tiktok", "instagram"].includes(a.platform.toLowerCase())) problems.push(`${a.platform} ${a.name}: open-slideshow posts photo slideshows to TikTok and Instagram only`);
  return { accounts: found, problems };
}
