import { existsSync } from "node:fs";
import { join } from "node:path";
import { deckSchema, slideSchema, type Deck, type DeckInput, type Slide } from "./schema.js";
import { renderDeck, renderHash, type RenderResult } from "./render.js";
import { lintDeck, platformsOf, renderContext, type LintResult } from "./lint.js";
import { tiktokIssues } from "./readability.js";
import { getTheme } from "./themes.js";
import { deckExists, loadDeck, parseWith, readJson, rendersDir, saveDeck, uniqueDeckId, UserError, writeAtomic, type Workspace } from "./workspace.js";
import { plainText } from "./text.js";

export interface Manifest {
  deck: string;
  hash: string;
  files: string[];
  size: Deck["size"];
  theme: string;
  rendered_at: string;
}

export const manifestFile = (ws: Workspace, id: string) => join(rendersDir(ws, id), "manifest.json");
export const readManifest = (ws: Workspace, id: string) => readJson<Manifest | null>(manifestFile(ws, id), null);

export function newDeck(ws: Workspace, input: Omit<DeckInput, "id"> & { id?: string }, opts: { overwrite?: boolean } = {}): Deck {
  const s = ws.settings;
  const firstTitle = input.slides?.find((x) => x.title)?.title;
  const id = input.id ?? uniqueDeckId(ws, input.topic ?? (firstTitle ? plainText(firstTitle) : "deck"));
  if (deckExists(ws, id) && !opts.overwrite) throw new UserError(`deck "${id}" already exists; use deck_update to change it`);
  const deck = parseWith(
    deckSchema,
    {
      size: s.defaults.size,
      theme: s.defaults.theme,
      language: s.defaults.language,
      ...input,
      id,
    },
    `deck ${id}`,
  );
  if (!getTheme(deck.theme)) throw new UserError(`unknown theme "${deck.theme}"; themes_list shows the 10 themes`);
  return saveDeck(ws, deck);
}

export interface DeckPatch extends Partial<Omit<Deck, "id" | "version" | "published" | "status" | "slides">> {
  slides?: Slide[];
  /** Changes to single slides by index (0-based), merged into the slide. */
  slide_edits?: { index: number; set: Partial<Slide> }[];
  insert?: { index: number; slide: Slide }[];
  remove?: number[];
  move?: { from: number; to: number };
}

export function updateDeck(ws: Workspace, id: string, patch: DeckPatch): Deck {
  const deck = loadDeck(ws, id);
  if (deck.status === "published") throw new UserError(`deck ${id} is already published; make a new deck (deck_create) instead of changing a posted one`);
  const { slides, slide_edits, insert, remove, move, ...rest } = patch;
  let next: Slide[] = slides ? slides.map((s) => parseWith(slideSchema, s, "slide")) : [...deck.slides];
  for (const e of slide_edits ?? []) {
    if (!next[e.index]) throw new UserError(`no slide ${e.index} (deck has ${next.length}, counted from 0)`);
    const merged: Record<string, unknown> = { ...next[e.index], ...e.set };
    for (const [k, v] of Object.entries(e.set)) if (v === null) delete merged[k];
    next[e.index] = parseWith(slideSchema, merged, `slide ${e.index}`);
  }
  if (remove?.length) {
    const drop = new Set(remove);
    for (const r of drop) if (!next[r]) throw new UserError(`no slide ${r} to remove`);
    next = next.filter((_, i) => !drop.has(i));
  }
  for (const ins of [...(insert ?? [])].sort((a, b) => a.index - b.index)) {
    if (ins.index < 0 || ins.index > next.length) throw new UserError(`cannot insert at ${ins.index}`);
    next.splice(ins.index, 0, parseWith(slideSchema, ins.slide, "slide"));
  }
  if (move) {
    if (!next[move.from] || move.to < 0 || move.to >= next.length) throw new UserError("move: index out of range");
    const [s] = next.splice(move.from, 1);
    next.splice(move.to, 0, s!);
  }
  const updated = { ...deck, ...rest, slides: next, status: "draft" as const };
  if (rest.theme && !getTheme(rest.theme)) throw new UserError(`unknown theme "${rest.theme}"`);
  return saveDeck(ws, parseWith(deckSchema, updated, `deck ${id}`));
}

export interface RenderOutcome extends RenderResult {
  dir: string;
  lint: LintResult;
}

export async function renderDeckById(ws: Workspace, id: string): Promise<RenderOutcome> {
  const deck = loadDeck(ws, id);
  const lint = await lintDeck(ws, deck);
  const ctx = renderContext(ws, deck);
  const dir = rendersDir(ws, id);
  const result = await renderDeck(deck, ctx, dir);
  const manifest: Manifest = { deck: id, hash: result.hash, files: result.files, size: deck.size, theme: deck.theme, rendered_at: new Date().toISOString() };
  writeAtomic(manifestFile(ws, id), JSON.stringify(manifest, null, 2));
  if (deck.status === "draft") saveDeck(ws, { ...deck, status: "rendered" });
  // What only a real render can see (the photo behind the words, images that failed to load),
  // and TikTok's buttons checked against the lines as they were drawn.
  const drawn = platformsOf(deck).has("tiktok") ? result.lines.flatMap((l, i) => tiktokIssues(l, deck.size, i)) : [];
  for (const i of [...result.issues, ...drawn]) {
    const list = i.level === "error" ? lint.errors : lint.warnings;
    if (![...lint.errors, ...lint.warnings].some((x) => x.code === i.code && x.slide === i.slide)) list.push({ level: i.level, code: i.code, message: i.message, slide: i.slide });
  }
  lint.ok = lint.errors.length === 0;
  return { ...result, dir, lint };
}

/** The renders on disk, only if they match the deck as it is now. */
export function freshRenders(ws: Workspace, deck: Deck): Manifest {
  const m = readManifest(ws, deck.id);
  if (!m) throw new UserError(`deck ${deck.id} is not rendered yet; run deck_render`);
  const now = renderHash(deck, renderContext(ws, deck));
  if (m.hash !== now) throw new UserError(`deck ${deck.id} changed since it was rendered; run deck_render again and look at it before publishing`);
  for (const f of m.files) if (!existsSync(join(rendersDir(ws, deck.id), f))) throw new UserError(`render ${f} is missing; run deck_render again`);
  return m;
}
