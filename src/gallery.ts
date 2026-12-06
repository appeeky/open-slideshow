import { join } from "node:path";
import sharp from "sharp";
import { contactSheet, laySlide, rasterize, tipNumbers } from "./render.js";
import { renderContext } from "./lint.js";
import { listImages } from "./images.js";
import { deckSchema, SIZES, type Deck, type Slide } from "./schema.js";
import { THEMES, getTheme } from "./themes.js";
import { TEMPLATES, assignSlots, getTemplate, type Template } from "./templates.js";
import { UserError } from "./workspace.js";
import { loadDeck, writeAtomic, type Workspace } from "./workspace.js";

/** A soft made-up photo so photo themes can be seen without any real image. */
async function samplePhoto(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1600"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3c9a0"/><stop offset="0.55" stop-color="#c98a6a"/><stop offset="1" stop-color="#3d3a4a"/></linearGradient><radialGradient id="g" cx="0.5" cy="0.62" r="0.5"><stop offset="0" stop-color="#ffe6b8" stop-opacity="0.9"/><stop offset="1" stop-color="#ffe6b8" stop-opacity="0"/></radialGradient></defs><rect width="1200" height="1600" fill="url(#s)"/><circle cx="600" cy="990" r="380" fill="url(#g)"/><path d="M0 1250 Q300 1150 600 1230 T1200 1200 V1600 H0Z" fill="#2b2a36"/></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toBuffer();
}

export interface Gallery {
  sheet: string;
  themes: { id: string; name: string; design: string; description: string }[];
}

/**
 * Every theme side by side. With a deck: its own cover and second slide; without: a sample about the app.
 * The user looks at one picture and picks a theme.
 */
export async function themeGallery(ws: Workspace, opts: { deck?: string; slides?: number } = {}): Promise<Gallery> {
  let deck: Deck;
  const own = listImages(ws).find((m) => m.width >= 600 && m.source !== "app-store");
  let tmpPhoto: string | undefined;
  if (opts.deck) deck = loadDeck(ws, opts.deck);
  else {
    const name = ws.settings.brand.name ?? ws.settings.app.name ?? "your app";
    if (!own) {
      tmpPhoto = join(ws.state, "cache", "sample-photo.jpg");
      writeAtomic(tmpPhoto, await samplePhoto());
    }
    const image = own ? own.ref : tmpPhoto!;
    const slides: Slide[] = [
      { kind: "cover", title: `3 things I wish I knew *before* ${name}`, image },
      { kind: "tip", title: "Start *smaller* than you think", body: "Five minutes a day beats one perfect hour a week.", image },
      { kind: "app", title: `This is why I use *${name}*`, body: ws.settings.brand.cta ?? "Free on the App Store." },
    ];
    deck = deckSchema.parse({ id: "theme-preview", size: ws.settings.defaults.size, slides });
  }
  const count = Math.min(opts.slides ?? 2, deck.slides.length);
  const buffers: Buffer[] = [];
  const labels: string[] = [];
  const resolve = (ref: string) => (tmpPhoto && ref === tmpPhoto ? tmpPhoto : null);
  for (const theme of THEMES) {
    const ctx = { ...renderContext(ws, { ...deck, theme: theme.id }), images: new Map<string, Buffer>() };
    const base = ctx.resolveImage;
    ctx.resolveImage = (ref) => resolve(ref) ?? base(ref);
    const nums = tipNumbers(deck.slides);
    for (let i = 0; i < count; i++) {
      const laid = await laySlide(ctx, { deck, slide: deck.slides[i]!, index: i, tipNumber: nums[i] });
      buffers.push(await rasterize(laid.tree, deck.size, 80));
      labels.push(i === 0 ? theme.id : "");
    }
  }
  const sheet = join(ws.state, "cache", opts.deck ? `themes-${opts.deck}.jpg` : "themes.jpg");
  writeAtomic(sheet, await contactSheet(buffers, deck.size, count * 2, labels));
  return { sheet, themes: THEMES.map((t) => ({ id: t.id, name: t.name, design: t.design, description: t.description })) };
}

/** Which slot of the template each example slide fills, for the labels under the preview. */
function slotLabels(t: Template, slides: Slide[]): string[] {
  const slots = assignSlots(t, slides.map((s) => s.kind));
  return slides.map((_, i) => (slots ? t.slots[slots[i]!]!.label : ""));
}

export interface TemplateGallery {
  sheet: string;
  theme: string;
  templates: { id: string; name: string; description: string }[];
}

/**
 * Every template as one row of example slides, in one theme, so the user sees the shapes and picks.
 * Photo themes use the workspace's own photos when there are some, otherwise a made-up photo.
 */
export async function templateGallery(ws: Workspace, opts: { theme?: string; templates?: string[] } = {}): Promise<TemplateGallery> {
  const themeId = opts.theme ?? ws.settings.defaults.theme;
  if (!getTheme(themeId)) throw new UserError(`unknown theme "${themeId}"`);
  const list = opts.templates?.length ? opts.templates.map((id) => getTemplate(id) ?? (() => { throw new UserError(`unknown template "${id}"`); })()) : TEMPLATES;
  const name = ws.settings.brand.name ?? ws.settings.app.name ?? "your app";
  const photos = listImages(ws).filter((m) => m.width >= 600 && m.source !== "app-store").map((m) => m.ref);
  let fallback: string | undefined;
  if (!photos.length) {
    fallback = join(ws.state, "cache", "sample-photo.jpg");
    writeAtomic(fallback, await samplePhoto());
  }
  const size = ws.settings.defaults.size;
  const columns = Math.max(...list.map((t) => t.example(name).length));
  const { width, height } = SIZES[size];
  const blank = await sharp({ create: { width, height, channels: 3, background: "#f2f2f2" } }).jpeg().toBuffer();
  const buffers: Buffer[] = [];
  const labels: string[] = [];
  let p = 0;
  for (const t of list) {
    const slides = t.example(name).map((s) => ({ ...s, image: s.kind === "app" ? undefined : photos.length ? photos[p++ % photos.length] : fallback }));
    const deck = deckSchema.parse({ id: "template-preview", size, theme: themeId, language: ws.settings.defaults.language, template: t.id, slides });
    const ctx = { ...renderContext(ws, deck), images: new Map<string, Buffer>() };
    const base = ctx.resolveImage;
    ctx.resolveImage = (ref) => (fallback && ref === fallback ? fallback : base(ref));
    const nums = tipNumbers(deck.slides);
    const parts = slotLabels(t, deck.slides);
    for (let i = 0; i < columns; i++) {
      if (i >= deck.slides.length) {
        buffers.push(blank);
        labels.push("");
        continue;
      }
      const laid = await laySlide(ctx, { deck, slide: deck.slides[i]!, index: i, tipNumber: nums[i] });
      buffers.push(await rasterize(laid.tree, size, 80));
      labels.push(i === 0 ? `${t.name.toUpperCase()} · ${parts[i]}` : parts[i]!);
    }
  }
  const sheet = join(ws.state, "cache", `templates-${themeId}.jpg`);
  writeAtomic(sheet, await contactSheet(buffers, size, columns, labels));
  return { sheet, theme: themeId, templates: list.map((t) => ({ id: t.id, name: t.name, description: t.description })) };
}
