import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, writeFileSync, appendFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import YAML from "yaml";
import { z } from "zod";
import { channelSchema, deckSchema, ID_PATTERN, settingsSchema, type Channel, type Deck, type Settings } from "./schema.js";

export const SETTINGS_FILE = "open-slideshow.yaml";
export const SPEC_FILE = "appeeky.spec.yaml";

export interface SpecInfo {
  file: string;
  app: { name: string; app_store_id?: string; play_package?: string; locale: string };
  playbook?: string;
  store_dir: string;
  accounts_file: string;
  posts_file: string;
  drafts_dir: string;
  comments_file: string;
  reviews_dir: string;
  screenshots_dir: string;
  /** Locales of the store listing (appeeky/store/<store>/<locale>.yaml), primary first. */
  locales: string[];
}

export interface Workspace {
  mode: "standalone" | "spec";
  root: string;
  /** Where decks, channels and images live. */
  dir: string;
  state: string;
  settings_file: string;
  settings: Settings;
  /** Whether a settings file exists (standalone) or the Spec repo was found. */
  initialized: boolean;
  spec?: SpecInfo;
  warnings: string[];
}

export class UserError extends Error {}

function walkUp(start: string, name: string): string | null {
  const home = homedir();
  let dir = resolve(start);
  for (;;) {
    if (existsSync(join(dir, name))) return dir;
    const parent = dirname(dir);
    if (parent === dir || dir === home) return null;
    dir = parent;
  }
}

function readYaml(file: string): unknown {
  const text = readFileSync(file, "utf8");
  try {
    return YAML.parse(text, { maxAliasCount: 50 }) ?? {};
  } catch (e) {
    throw new UserError(`${file}: not valid YAML (${(e as Error).message.split("\n")[0]})`);
  }
}

function zodMessage(file: string, err: z.ZodError): string {
  return `${file}:\n${err.issues.map((i) => `  ${i.path.join(".") || "(root)"}: ${i.message}`).join("\n")}`;
}

export function parseWith<T extends z.ZodTypeAny>(schema: T, data: unknown, file: string): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) throw new UserError(zodMessage(file, r.error));
  return r.data;
}

/** Writes through a temp file so a crash never leaves half a file. */
export function writeAtomic(file: string, content: string | Buffer) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, content);
  renameSync(tmp, file);
}

const specAppSchema = z
  .object({
    app: z.object({ name: z.string().min(1), primaryLocale: z.string().optional() }).passthrough(),
    stores: z
      .object({
        appStore: z.object({ appId: z.string() }).passthrough().optional(),
        googlePlay: z.object({ packageName: z.string().optional(), appId: z.string().optional() }).passthrough().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

function specLocales(storeDir: string, primary: string): string[] {
  const found = new Set<string>([primary]);
  for (const store of ["app-store", "google-play"]) {
    const dir = join(storeDir, store);
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).sort()) if (/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?\.ya?ml$/.test(f)) found.add(f.replace(/\.ya?ml$/, ""));
  }
  return [...found];
}

function readSpec(root: string): SpecInfo {
  const file = join(root, SPEC_FILE);
  // Spec owns this file and checks it fully; we only read what we need, and stop if even that is broken.
  const data = parseWith(specAppSchema, readYaml(file), file);
  const playbook = join(root, "appeeky", "playbook.md");
  const appId = data.stores?.appStore?.appId;
  const gp = data.stores?.googlePlay;
  return {
    file,
    app: {
      name: data.app.name,
      app_store_id: appId && /^\d+$/.test(appId) ? appId : undefined,
      play_package: gp?.packageName ?? gp?.appId,
      locale: data.app.primaryLocale ?? "en-US",
    },
    playbook: existsSync(playbook) ? playbook : undefined,
    store_dir: join(root, "appeeky", "store"),
    accounts_file: join(root, "appeeky", "social", "accounts.yaml"),
    posts_file: join(root, "appeeky", "social", "posts.jsonl"),
    drafts_dir: join(root, "appeeky", "social", "drafts"),
    comments_file: join(root, "appeeky", "social", "comments.jsonl"),
    reviews_dir: join(root, "appeeky", "reviews"),
    screenshots_dir: join(root, "appeeky", "screenshots"),
    locales: specLocales(join(root, "appeeky", "store"), data.app.primaryLocale ?? "en-US"),
  };
}

export function openWorkspace(cwd = process.cwd()): Workspace {
  const warnings: string[] = [];
  const specRoot = walkUp(cwd, SPEC_FILE);
  const settingsRoot = walkUp(cwd, SETTINGS_FILE);
  if (specRoot && (!settingsRoot || specRoot.length >= settingsRoot.length || settingsRoot.startsWith(specRoot))) {
    const spec = readSpec(specRoot);
    const dir = join(specRoot, "appeeky", "social", "slides");
    const settingsFile = join(dir, SETTINGS_FILE);
    const settings = existsSync(settingsFile) ? parseWith(settingsSchema, readYaml(settingsFile), settingsFile) : settingsSchema.parse({});
    // Spec is the source of truth; our settings only fill what Spec does not say.
    if (settings.app.name && settings.app.name !== spec.app.name) warnings.push(`${SETTINGS_FILE} names the app "${settings.app.name}" but ${SPEC_FILE} says "${spec.app.name}"; using Spec's`);
    if (settings.app.app_store_id && spec.app.app_store_id && settings.app.app_store_id !== spec.app.app_store_id)
      warnings.push(`${SETTINGS_FILE} has App Store id ${settings.app.app_store_id} but ${SPEC_FILE} has ${spec.app.app_store_id}; using Spec's`);
    settings.app.name = spec.app.name;
    settings.app.app_store_id = spec.app.app_store_id ?? settings.app.app_store_id;
    settings.app.play_package = spec.app.play_package ?? settings.app.play_package;
    if (!existsSync(spec.accounts_file)) warnings.push("Spec has no appeeky/social/accounts.yaml yet: run `appeeky-spec social pull` to see your connected accounts");
    return { mode: "spec", root: specRoot, dir, state: join(specRoot, ".appeeky", "slides"), settings_file: settingsFile, settings, initialized: true, spec, warnings };
  }
  const root = settingsRoot ?? resolve(cwd);
  const settingsFile = join(root, SETTINGS_FILE);
  const settings = existsSync(settingsFile) ? parseWith(settingsSchema, readYaml(settingsFile), settingsFile) : settingsSchema.parse({});
  return { mode: "standalone", root, dir: root, state: join(root, ".open-slideshow"), settings_file: settingsFile, settings, initialized: existsSync(settingsFile), warnings };
}

export function initWorkspace(cwd: string, settings: Partial<Settings> = {}): Workspace {
  const ws = openWorkspace(cwd);
  mkdirSync(join(ws.dir, "decks"), { recursive: true });
  mkdirSync(join(ws.dir, "channels"), { recursive: true });
  mkdirSync(join(ws.dir, "images"), { recursive: true });
  mkdirSync(ws.state, { recursive: true });
  if (!existsSync(ws.settings_file)) {
    const merged = settingsSchema.parse({ ...settings });
    writeAtomic(ws.settings_file, settingsYaml(merged));
  }
  if (ws.mode === "standalone") {
    const gi = join(ws.root, ".gitignore");
    const line = ".open-slideshow/cache/";
    if (!existsSync(gi) || !readFileSync(gi, "utf8").includes(line)) appendFileSync(gi, `${existsSync(gi) ? "\n" : ""}${line}\n`);
  }
  return openWorkspace(cwd);
}

export function settingsYaml(s: Settings): string {
  return `# open-slideshow settings: what your agent needs to know about the app and the brand.\n# Not a format to learn: run \`open-slideshow brand\` or ask your agent to fill it in.\n${YAML.stringify(s)}`;
}

export function saveSettings(ws: Workspace, settings: Settings) {
  const s = settingsSchema.parse(settings);
  if (ws.mode === "spec") {
    // Never copy Spec's own facts into our file.
    s.app = { country: s.app.country };
  }
  writeAtomic(ws.settings_file, settingsYaml(s));
  ws.settings = settings;
}

// ---------- ids and paths ----------
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/;

export function checkId(id: string, what = "id"): string {
  if (!ID_PATTERN.test(id) || RESERVED.test(id)) throw new UserError(`${what} "${id}": use lowercase letters, digits and dashes (max 64)`);
  return id;
}

export function slugify(text: string): string {
  const s = text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/ı/g, "i")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/, "");
  return s || "deck";
}

export const deckDir = (ws: Workspace, id: string) => join(ws.dir, "decks", checkId(id, "deck id"));
export const deckFile = (ws: Workspace, id: string) => join(deckDir(ws, id), "deck.yaml");
export const rendersDir = (ws: Workspace, id: string) => join(deckDir(ws, id), "renders");
export const channelFile = (ws: Workspace, id: string) => join(ws.dir, "channels", `${checkId(id, "channel id")}.yaml`);
export const imagesDir = (ws: Workspace) => join(ws.dir, "images");

/** True when `child` is `parent` or inside it, after following links. */
/** The real path, following links, even for a file that does not exist yet (its nearest existing folder is resolved). */
function realish(path: string): string {
  let dir = resolve(path);
  const rest: string[] = [];
  while (!existsSync(dir)) {
    const parent = dirname(dir);
    if (parent === dir) break;
    rest.unshift(dir.slice(parent.length + (parent.endsWith(sep) ? 0 : 1)));
    dir = parent;
  }
  return join(existsSync(dir) ? realpathSync(dir) : dir, ...rest);
}

export function isInside(parent: string, child: string): boolean {
  const p = realish(parent);
  const c = realish(child);
  const rel = relative(p, c);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel) && !rel.startsWith(`..${sep}`));
}

/** A slide's image: a name in images/ or a path inside the workspace. Never outside it. */
export function resolveImage(ws: Workspace, ref: string): string | null {
  if (!ref || ref.includes("\0")) return null;
  const candidates = isAbsolute(ref) ? [ref] : [join(imagesDir(ws), ref), join(ws.dir, ref), join(ws.root, ref)];
  for (const c of candidates) {
    if (!existsSync(c)) continue;
    if (!isInside(ws.root, c)) return null;
    if (!statSync(c).isFile()) continue;
    return realpathSync(c);
  }
  return null;
}

// ---------- decks ----------
export function deckExists(ws: Workspace, id: string): boolean {
  return existsSync(deckFile(ws, id));
}

export function loadDeck(ws: Workspace, id: string): Deck {
  const file = deckFile(ws, id);
  if (!existsSync(file)) throw new UserError(`no deck "${id}"; deck_list shows the decks`);
  const deck = parseWith(deckSchema, readYaml(file), file);
  if (deck.id !== id) throw new UserError(`${file}: id is "${deck.id}" but the folder is "${id}"`);
  return deck;
}

export function saveDeck(ws: Workspace, deck: Deck): Deck {
  const parsed = parseWith(deckSchema, deck, `deck ${deck.id}`);
  writeAtomic(deckFile(ws, parsed.id), YAML.stringify(parsed, { lineWidth: 0 }));
  return parsed;
}

export function listDecks(ws: Workspace): { id: string; deck?: Deck; error?: string }[] {
  const dir = join(ws.dir, "decks");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((d) => ID_PATTERN.test(d) && existsSync(join(dir, d, "deck.yaml")))
    .sort()
    .map((id) => {
      try {
        return { id, deck: loadDeck(ws, id) };
      } catch (e) {
        return { id, error: (e as Error).message };
      }
    });
}

export function uniqueDeckId(ws: Workspace, base: string): string {
  const slug = RESERVED.test(slugify(base)) ? `${slugify(base)}-deck` : slugify(base);
  if (!deckExists(ws, slug)) return slug;
  for (let i = 2; i < 1000; i++) if (!deckExists(ws, `${slug}-${i}`)) return `${slug}-${i}`;
  throw new UserError("too many decks with the same name");
}

// ---------- channels ----------
export function loadChannel(ws: Workspace, id: string): Channel {
  const file = channelFile(ws, id);
  if (!existsSync(file)) throw new UserError(`no channel "${id}"`);
  const ch = parseWith(channelSchema, readYaml(file), file);
  if (ch.id !== id) throw new UserError(`${file}: id is "${ch.id}" but the file is "${id}.yaml"`);
  return ch;
}

export function saveChannel(ws: Workspace, ch: Channel): Channel {
  const parsed = parseWith(channelSchema, ch, `channel ${ch.id}`);
  writeAtomic(channelFile(ws, parsed.id), YAML.stringify(parsed, { lineWidth: 0 }));
  return parsed;
}

export function listChannels(ws: Workspace): { id: string; channel?: Channel; error?: string }[] {
  const dir = join(ws.dir, "channels");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".yaml") && ID_PATTERN.test(f.slice(0, -5)))
    .sort()
    .map((f) => {
      const id = f.slice(0, -5);
      try {
        return { id, channel: loadChannel(ws, id) };
      } catch (e) {
        return { id, error: (e as Error).message };
      }
    });
}

// ---------- state ----------
export function readJson<T>(file: string, fallback: T): T {
  if (!existsSync(file)) return fallback;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

export function readJsonl<T>(file: string): T[] {
  if (!existsSync(file)) return [];
  const out: T[] = [];
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line) as T);
    } catch {
      /* a torn last line after a crash: skip it */
    }
  }
  return out;
}

export interface HistoryEntry {
  deck: string;
  channel?: string;
  hook: string;
  topic?: string;
  at: string;
  provider: string;
  post_id?: string;
  scheduled_for?: string;
}

export function historyFile(ws: Workspace) {
  return join(ws.state, "history.jsonl");
}

export function appendHistory(ws: Workspace, e: HistoryEntry) {
  mkdirSync(ws.state, { recursive: true });
  appendFileSync(historyFile(ws), `${JSON.stringify(e)}\n`);
}
