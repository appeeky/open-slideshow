import { DateTime } from "luxon";
import { normalizeHook, usedHooks } from "./brand.js";
import { newDeck } from "./decks.js";
import { slideSchema, type Deck, type Slide } from "./schema.js";
import { listDecks, loadDeck, parseWith, saveDeck, uniqueDeckId, UserError, type Workspace } from "./workspace.js";

/** Everything about a deck's look and where it goes, without its history. */
function design(d: Deck) {
  return {
    channel: d.channel,
    language: d.language,
    size: d.size,
    theme: d.theme,
    colors: d.colors,
    full_cover: d.full_cover,
    text_style: d.text_style,
    show_handle: d.show_handle,
    caption: d.caption,
    hashtags: d.hashtags,
    accounts: d.accounts,
    tiktok: d.tiktok,
    topic: d.topic,
    template: d.template,
  };
}

const coverIndex = (slides: Slide[]) => {
  const i = slides.findIndex((s) => s.kind === "cover");
  return i === -1 ? 0 : i;
};

function withHook(slides: Slide[], hook: string): Slide[] {
  const i = coverIndex(slides);
  return slides.map((s, j) => (j === i ? parseWith(slideSchema, { ...s, title: hook }, `slide ${i}`) : s));
}

const shiftDays = (when: string | undefined, days: number) => (when && days ? DateTime.fromISO(when, { setZone: true }).plus({ days }).toISO({ suppressMilliseconds: true }) ?? undefined : when);

// ---------- hook tests ----------

const LETTERS = ["a", "b", "c", "d", "e"];

/**
 * A hook test: copies of a deck that differ only in the cover's hook. The first deck is variant a;
 * each new hook becomes b, c… With spread_days, each copy is scheduled that many days after the one
 * before, so the variants do not compete with each other on the same day.
 */
export function hookTest(ws: Workspace, id: string, hooks: string[], opts: { spread_days?: number } = {}): Deck[] {
  const base = loadDeck(ws, id);
  if (base.status === "published") throw new UserError(`deck ${id} is already published; test hooks on a new deck (or deck_repost for a second go)`);
  if (base.variant && base.variant !== "a") throw new UserError(`deck ${id} is variant ${base.variant} of ${base.experiment}; start from variant a`);
  if (!hooks.length || hooks.length > 4) throw new UserError("give 1 to 4 new hooks (variant a is the deck as it is)");
  const seen = new Set([normalizeHook(base.slides[coverIndex(base.slides)]?.title ?? "")]);
  for (const h of hooks) {
    const k = normalizeHook(h);
    if (!k || seen.has(k)) throw new UserError(`each hook must be different: "${h}"`);
    seen.add(k);
  }
  const experiment = base.experiment ?? base.id;
  const existing = listDecks(ws).filter((d) => d.deck?.experiment === experiment).length;
  if (existing + hooks.length > LETTERS.length && existing) throw new UserError(`an experiment has at most ${LETTERS.length} variants`);
  const a = saveDeck(ws, { ...base, experiment, variant: "a" });
  const out = [a];
  hooks.forEach((hook, i) => {
    const letter = LETTERS[Math.max(existing, 1) + i]!;
    out.push(
      newDeck(ws, {
        ...design(base),
        id: uniqueDeckId(ws, `${base.id}-${letter}`),
        slides: withHook(base.slides, hook),
        when: shiftDays(base.when, (opts.spread_days ?? 0) * (i + 1)),
        experiment,
        variant: letter,
      }),
    );
  });
  return out;
}

// ---------- series ----------

/** The next part of a series. The first deck becomes part 1 when it is not in a series yet. */
export function seriesNext(ws: Workspace, id: string, slides: Slide[], opts: { topic?: string; of?: number; label?: string; when?: string } = {}): Deck {
  const prev = loadDeck(ws, id);
  let series = prev.series;
  if (!series) {
    series = { id: prev.id, part: 1, ...(opts.of ? { of: opts.of } : {}), ...(opts.label ? { label: opts.label } : {}) };
    // A posted deck keeps its look; the series starts from it anyway.
    if (prev.status !== "published") saveDeck(ws, { ...prev, series, status: "draft" });
  }
  const part = Math.max(series.part, ...listDecks(ws).filter((d) => d.deck?.series?.id === series!.id).map((d) => d.deck!.series!.part)) + 1;
  const of = opts.of ?? series.of;
  if (of && part > of) throw new UserError(`the series has ${of} parts and part ${of} exists; raise "of" to add more`);
  return newDeck(ws, {
    ...design(prev),
    id: uniqueDeckId(ws, `${series.id}-part-${part}`),
    topic: opts.topic ?? prev.topic,
    slides,
    when: opts.when,
    series: { id: series.id, part, ...(of ? { of } : {}), ...(opts.label ?? series.label ? { label: opts.label ?? series.label } : {}) },
  });
}

export function listSeries(ws: Workspace) {
  const by = new Map<string, Deck[]>();
  for (const d of listDecks(ws)) if (d.deck?.series) by.set(d.deck.series.id, [...(by.get(d.deck.series.id) ?? []), d.deck]);
  return [...by.entries()].map(([id, ds]) => ({
    id,
    parts: ds
      .sort((a, b) => a.series!.part - b.series!.part)
      .map((d) => ({ deck: d.id, part: d.series!.part, of: d.series!.of, status: d.status, when: d.when, hook: d.slides[coverIndex(d.slides)]?.title })),
  }));
}

// ---------- translations ----------

/**
 * The same deck in another language. The agent writes the translated slides; this keeps every
 * image, crop and number from the original, and checks the slides line up one to one.
 */
export function translateDeck(ws: Workspace, id: string, language: string, t: { slides: Partial<Slide>[]; caption?: string; hashtags?: string[]; accounts?: string[]; when?: string }): Deck {
  const src = loadDeck(ws, id);
  if (src.translation_of) throw new UserError(`deck ${id} is itself a translation of ${src.translation_of}; translate the original`);
  if (language.toLowerCase() === src.language.toLowerCase()) throw new UserError(`deck ${id} is already in ${src.language}`);
  if (t.slides.length !== src.slides.length) throw new UserError(`the translation has ${t.slides.length} slides; the original has ${src.slides.length}. Translate every slide, in order`);
  const slides = src.slides.map((s, i) => {
    const tr = t.slides[i]!;
    if (tr.kind && tr.kind !== s.kind) throw new UserError(`slide ${i + 1} is a ${s.kind} in the original but ${tr.kind} in the translation`);
    if (s.items?.length && tr.items && tr.items.length !== s.items.length) throw new UserError(`slide ${i + 1}: the original list has ${s.items.length} items`);
    // Words come from the translation; the picture and its crop stay.
    return parseWith(slideSchema, { ...s, ...tr, kind: s.kind, image: s.image, focus: s.focus, number: s.number }, `slide ${i + 1}`);
  });
  return newDeck(ws, {
    ...design(src),
    id: uniqueDeckId(ws, `${src.id}-${language.toLowerCase()}`),
    language,
    slides,
    caption: t.caption ?? "",
    hashtags: t.hashtags ?? [],
    accounts: t.accounts ?? src.accounts,
    when: t.when,
    translation_of: src.id,
  });
}

// ---------- reposts ----------

/**
 * A deck that did well, posted again with a new hook. Platforms push down copies of the same post,
 * so the cover must change; the middle slides can be reordered too.
 */
export function repostDeck(ws: Workspace, id: string, hook: string, opts: { order?: number[]; min_days?: number; now?: Date } = {}): Deck {
  const src = loadDeck(ws, id);
  const last = src.published.at(-1);
  if (!last) throw new UserError(`deck ${id} was never published; publish it instead`);
  const days = opts.min_days ?? 30;
  const posted = Date.parse(last.scheduled_for ?? last.at);
  const age = ((opts.now ?? new Date()).getTime() - posted) / 86_400_000;
  if (age < days) throw new UserError(`deck ${id} went out ${Math.floor(age)} days ago; wait ${days} days before posting it again`);
  const key = normalizeHook(hook);
  const used = usedHooks(ws, 1000).find((h) => normalizeHook(h.hook) === key);
  if (!key || used) throw new UserError(`"${hook}" was used before${used?.deck ? ` (${used.deck})` : ""}; a repost needs a hook people have not seen`);
  let slides = withHook(src.slides, hook);
  if (opts.order) {
    const n = slides.length;
    const sorted = [...opts.order].sort((a, b) => a - b);
    if (sorted.length !== n || sorted.some((v, i) => v !== i)) throw new UserError(`order must list every slide index 0–${n - 1} once`);
    if (opts.order[0] !== coverIndex(slides)) throw new UserError("the cover stays first");
    slides = opts.order.map((i) => slides[i]!);
  }
  return newDeck(ws, { ...design(src), id: uniqueDeckId(ws, `${src.id}-again`), slides, repost_of: src.id });
}
