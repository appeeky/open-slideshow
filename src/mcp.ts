import { readFileSync } from "node:fs";
import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import sharp from "sharp";
import { z } from "zod";
import { brandContext, ensureIcon, fetchAppStore } from "./brand.js";
import { newDeck, readManifest, renderDeckById, updateDeck } from "./decks.js";
import { templateGallery, themeGallery } from "./gallery.js";
import { TEMPLATES, templateGuide } from "./templates.js";
import { hitsSheet, importHit, importImageFromFile, importImageFromUrl, listImages, searchImages, type ImageHit } from "./images.js";
import { lintDeck } from "./lint.js";
import { AppeekyClient, PostizClient, publishDeck } from "./publish.js";
import { viralLines, viralSearch, viralSheet, type ViralKind, type ViralSince } from "./viral.js";
import { assignSlot, dueSlots, planSlots, readPlan, savePlan } from "./schedule.js";
import { brandSchema, channelSchema, colorsSchema, sizeSchema, slideSchema, textStyleSchema, tiktokOptionsSchema } from "./schema.js";
import { THEMES } from "./themes.js";
import { initWorkspace, isInside, listChannels, listDecks, loadChannel, loadDeck, openWorkspace, saveChannel, saveSettings, UserError, type Workspace } from "./workspace.js";
import { VERSION } from "./version.js";
import { guideText, guideTopics } from "./skill.js";

type Content = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };
const text = (t: string): Content => ({ type: "text", text: t });
const json = (v: unknown): Content => text(JSON.stringify(v, null, 2));

async function imageContent(file: string, maxWidth = 1500): Promise<Content> {
  const buf = await sharp(readFileSync(file)).resize({ width: maxWidth, withoutEnlargement: true }).jpeg({ quality: 78 }).toBuffer();
  return { type: "image", data: buf.toString("base64"), mimeType: "image/jpeg" };
}

function wrap<A>(fn: (args: A, ws: Workspace) => Promise<Content[]>) {
  return async (args: A) => {
    try {
      const ws = openWorkspace(process.env.OPEN_SLIDESHOW_DIR ?? process.cwd());
      const content = await fn(args, ws);
      if (ws.warnings.length) content.push(text(`Workspace warnings:\n${ws.warnings.map((w) => `- ${w}`).join("\n")}`));
      return { content };
    } catch (e) {
      const msg = e instanceof UserError || e instanceof Error ? e.message : String(e);
      return { content: [text(msg)], isError: true };
    }
  };
}

const deckFields = {
  size: sizeSchema.optional().describe("4:5 (feed, default), 1:1 or 9:16 (full-screen TikTok)"),
  theme: z.string().optional().describe("theme id from themes_list"),
  colors: colorsSchema.optional().describe("brand colours instead of the theme's"),
  full_cover: z.boolean().optional(),
  text_style: textStyleSchema.optional(),
  show_handle: z.boolean().optional(),
  caption: z.string().max(4000).optional(),
  hashtags: z.array(z.string()).max(30).optional().describe("without #, 3–5 relevant ones"),
  accounts: z.array(z.string()).optional().describe('e.g. ["tiktok"], ["instagram:@handle"], ["tiktok:all"]'),
  when: z.string().optional().describe("ISO time with zone to schedule, e.g. 2026-12-08T18:30:00+03:00"),
  tiktok: tiktokOptionsSchema.optional(),
  topic: z.string().max(200).optional(),
  template: z.string().optional().describe("template id from templates_list; lint checks the slides follow it"),
  language: z.string().optional(),
  channel: z.string().optional(),
};

export function createServer(): McpServer {
  const server = new McpServer(
    { name: "open-slideshow", version: VERSION },
    {
      instructions:
        "open-slideshow makes TikTok slideshows and Instagram carousels on this machine. You write the words; open-slideshow renders, checks and publishes. " +
        "Always start with brand_context and follow it (tone, claims, hooks already used). If it lists missing brand facts, ask the user and save them with brand_set before writing. " +
        "Detailed guides for every step and error: the guide tool. Let the user pick a theme with themes_preview and a shape with templates_preview. Then deck_create (with template) → deck_render → look at the sheet → fix → deck_publish (preview first; confirm only after the user says yes).",
    },
  );

  server.registerTool(
    "guide",
    { description: `Detailed open-slideshow guide on one topic: ${guideTopics().join(", ")}. Read the one you need when the task gets there (e.g. review after rendering, troubleshooting on an error).`, inputSchema: { topic: z.string() } },
    wrap(async (a: { topic: string }) => {
      const t = guideText(a.topic);
      if (!t) throw new UserError(`no guide "${a.topic}"; topics: ${guideTopics().join(", ")}`);
      return [text(t)];
    }),
  );

  server.registerTool(
    "workspace_info",
    { description: "Where open-slideshow works here (standalone folder or Appeeky Spec repo), and what is in it." },
    wrap(async (_a, ws) => [
      json({ mode: ws.mode, root: ws.root, dir: ws.dir, initialized: ws.initialized, app: ws.settings.app, default_theme: ws.settings.defaults.theme, decks: listDecks(ws).map((d) => ({ id: d.id, status: d.deck?.status, error: d.error })), channels: listChannels(ws).map((c) => c.id), images: listImages(ws).length }),
    ]),
  );

  server.registerTool(
    "workspace_init",
    { description: "Set up open-slideshow in this folder (only needed outside a Spec repo).", inputSchema: { app_name: z.string().optional(), app_store_id: z.string().optional(), theme: z.string().optional() } },
    wrap(async (a: { app_name?: string; app_store_id?: string; theme?: string }) => {
      const ws = initWorkspace(process.env.OPEN_SLIDESHOW_DIR ?? process.cwd(), { app: { name: a.app_name, app_store_id: a.app_store_id, country: "us" }, ...(a.theme ? { defaults: { theme: a.theme, size: "4:5", language: "en" } } : {}) } as never);
      return [text(`ready in ${ws.dir} (${ws.mode} mode). Next: brand_context.`)];
    }),
  );

  server.registerTool(
    "brand_context",
    { description: "Everything about the app and brand to write slides in its voice: what it does, audience, tone, claims never to make, the App Store listing, the Spec playbook, hooks already used and how they did, and phrases to avoid. Call it before writing any slide.", inputSchema: { offline: z.boolean().optional() } },
    wrap(async (a: { offline?: boolean }, ws) => {
      const ctx = await brandContext(ws, { offline: a.offline });
      return [text(ctx.markdown), json({ missing: ctx.missing, questions: ctx.questions, used_hooks: ctx.used_hooks.length })];
    }),
  );

  server.registerTool(
    "brand_set",
    {
      description: "Save brand facts the user told you (merged into what is there). Lists replace the old list. In a Spec repo the playbook stays the main source; this fills the rest.",
      inputSchema: { brand: brandSchema.partial().describe("name, handle, one_liner, audience, tone[], voice_examples[], words_to_use[], words_to_avoid[], claims_allowed[], claims_never[], cta, colors, icon, notes"), app_store_id: z.string().optional(), default_theme: z.string().optional(), default_size: sizeSchema.optional() },
    },
    wrap(async (a: { brand?: Record<string, unknown>; app_store_id?: string; default_theme?: string; default_size?: "4:5" | "1:1" | "9:16" }, ws) => {
      const s = structuredClone(ws.settings);
      s.brand = brandSchema.parse({ ...s.brand, ...(a.brand ?? {}) });
      if (a.app_store_id) {
        if (ws.mode === "spec") throw new UserError("in a Spec repo the App Store id comes from appeeky.spec.yaml");
        s.app.app_store_id = a.app_store_id;
      }
      if (a.default_theme) {
        if (!THEMES.some((t) => t.id === a.default_theme)) throw new UserError(`unknown theme ${a.default_theme}`);
        s.defaults.theme = a.default_theme;
      }
      if (a.default_size) s.defaults.size = a.default_size;
      if (s.brand.icon && !listImages(ws).some((m) => m.ref === s.brand.icon)) throw new UserError("brand.icon must be an image imported with image_import (its ref)");
      saveSettings(ws, s);
      if (s.app.app_store_id && !s.brand.icon) {
        const ws2 = openWorkspace(ws.root);
        const icon = await ensureIcon(ws2, await fetchAppStore(ws2, s.app.app_store_id, s.app.country));
        if (icon) {
          ws2.settings.brand.icon = icon;
          saveSettings(ws2, ws2.settings);
        }
      }
      return [text(`saved to ${ws.settings_file}`)];
    }),
  );

  server.registerTool(
    "themes_list",
    { description: "The 10 slide themes: id, look and when to use each." },
    wrap(async () => [json(THEMES.map((t) => ({ id: t.id, name: t.name, design: t.design, description: t.description, needs_photos: t.design === "photo" })))]),
  );

  server.registerTool(
    "themes_preview",
    { description: "One picture with every theme side by side, so the user can pick. With deck, uses that deck's own slides. Show the picture to the user and ask which one; save it with brand_set default_theme or deck_update theme.", inputSchema: { deck: z.string().optional(), slides: z.number().int().min(1).max(3).optional() } },
    wrap(async (a: { deck?: string; slides?: number }, ws) => {
      const g = await themeGallery(ws, a);
      return [text(`Themes, left to right in pairs (labels above each): ${g.themes.map((t) => t.id).join(", ")}\nFile: ${g.sheet}`), await imageContent(g.sheet, 1800)];
    }),
  );

  server.registerTool(
    "templates_list",
    { description: "Slideshow shapes (tips, mistakes, story, before-after, ranking, quotes, checklist): which slides in which order, what to write on each, and when each works. Pick one with the user before writing; set it as the deck's template." },
    wrap(async () => [json(TEMPLATES.map(templateGuide))]),
  );

  server.registerTool(
    "templates_preview",
    { description: "One picture with every template as a row of example slides, in a theme (default: the user's theme). Show it to the user and ask which shape fits; it also shows how the theme looks across a whole deck.", inputSchema: { theme: z.string().optional(), templates: z.array(z.string()).optional() } },
    wrap(async (a: { theme?: string; templates?: string[] }, ws) => {
      const g = await templateGallery(ws, a);
      return [text(`Templates in ${g.theme}, one per row: ${g.templates.map((t) => `${t.id} (${t.description})`).join("; ")}\nFile: ${g.sheet}`), await imageContent(g.sheet, 1800)];
    }),
  );

  server.registerTool(
    "deck_create",
    {
      description:
        "Write a new slideshow, usually following a template (templates_list). Slides: cover (the hook, title), tip (title + body, numbered automatically), list (title + items), quote (title = the quote, author), bridge (turn to the app), app (shows the app icon and name), text (body only). Wrap words in *stars* for the accent colour. Keep each slide under ~25 words.",
      inputSchema: { id: z.string().optional().describe("folder name; made from the topic when left out"), slides: z.array(slideSchema).min(1).max(35), ...deckFields },
    },
    wrap(async (a: Record<string, unknown>, ws) => {
      const deck = newDeck(ws, a as never);
      const lint = await lintDeck(ws, deck);
      return [json({ id: deck.id, file: join(ws.dir, "decks", deck.id, "deck.yaml"), errors: lint.errors, warnings: lint.warnings }), text("Next: fix errors with deck_update, then deck_render and look at the sheet.")];
    }),
  );

  server.registerTool(
    "deck_update",
    {
      description: "Change a deck: any field, the whole slides list, or single slides (slide_edits by 0-based index; a null value removes a field), insert, remove, move.",
      inputSchema: {
        id: z.string(),
        slides: z.array(slideSchema).optional(),
        slide_edits: z.array(z.object({ index: z.number().int().min(0), set: z.record(z.unknown()) })).optional(),
        insert: z.array(z.object({ index: z.number().int().min(0), slide: slideSchema })).optional(),
        remove: z.array(z.number().int().min(0)).optional(),
        move: z.object({ from: z.number().int(), to: z.number().int() }).optional(),
        ...deckFields,
      },
    },
    wrap(async (a: Record<string, unknown> & { id: string }, ws) => {
      const { id, ...patch } = a;
      const deck = updateDeck(ws, id, patch as never);
      const lint = await lintDeck(ws, deck);
      return [json({ id: deck.id, slides: deck.slides.length, errors: lint.errors, warnings: lint.warnings })];
    }),
  );

  server.registerTool(
    "deck_get",
    { description: "A deck's content and status.", inputSchema: { id: z.string() } },
    wrap(async (a: { id: string }, ws) => [json({ ...loadDeck(ws, a.id), rendered: readManifest(ws, a.id) })]),
  );

  server.registerTool(
    "deck_list",
    { description: "All decks with status and hook." },
    wrap(async (_a, ws) => [json(listDecks(ws).map((d) => ({ id: d.id, status: d.deck?.status, theme: d.deck?.theme, slides: d.deck?.slides.length, hook: d.deck?.slides[0]?.title, when: d.deck?.when, error: d.error })))]),
  );

  server.registerTool(
    "deck_lint",
    { description: "Check a deck without rendering: text that does not fit, missing images and glyphs, platform limits, banned phrases, brand rules, repeated hooks.", inputSchema: { id: z.string(), platforms: z.array(z.enum(["tiktok", "instagram"])).optional() } },
    wrap(async (a: { id: string; platforms?: ("tiktok" | "instagram")[] }, ws) => [json(await lintDeck(ws, loadDeck(ws, a.id), { platforms: a.platforms }))]),
  );

  server.registerTool(
    "deck_render",
    { description: "Render the deck to JPEGs and return a sheet of all slides to look at. Always look at it before publishing: check that words are readable over the photos and nothing is cut.", inputSchema: { id: z.string(), slide: z.number().int().min(1).optional().describe("also return this slide (1-based) full size") } },
    wrap(async (a: { id: string; slide?: number }, ws) => {
      const r = await renderDeckById(ws, a.id);
      const out: Content[] = [json({ dir: r.dir, files: r.files, errors: r.lint.errors, warnings: r.lint.warnings }), await imageContent(join(r.dir, r.sheet), 1600)];
      if (a.slide && r.files[a.slide - 1]) out.push(await imageContent(join(r.dir, r.files[a.slide - 1]!), 1080));
      return out;
    }),
  );

  server.registerTool(
    "image_search",
    { description: "Find photos. Openverse needs no key (CC0, public domain, CC BY only); Unsplash or Pexels with the user's own UNSPLASH_ACCESS_KEY / PEXELS_API_KEY. Returns thumbnails to pick from; then image_import with the hit.", inputSchema: { query: z.string().min(2).max(200), provider: z.enum(["openverse", "unsplash", "pexels"]).optional(), orientation: z.enum(["portrait", "landscape", "square"]).optional(), limit: z.number().int().min(1).max(30).optional() } },
    wrap(async (a: { query: string; provider?: ImageHit["provider"]; orientation?: "portrait" | "landscape" | "square"; limit?: number }) => {
      const hits = await searchImages(a.query, { ...a, orientation: a.orientation ?? "portrait" });
      if (!hits.length) return [text("nothing found; try other words (concrete things work best: 'messy desk at night', not 'productivity')")];
      const sheet = await hitsSheet(hits);
      return [
        json(hits.map((h, i) => ({ n: i + 1, ...h }))),
        ...(sheet ? [text("Numbered thumbnails: pick photos that fit the slide's words and look like a real phone photo."), { type: "image" as const, data: sheet.toString("base64"), mimeType: "image/jpeg" }] : []),
      ];
    }),
  );

  server.registerTool(
    "viral_search",
    { description: "What already works on TikTok for a topic: the most liked photo slideshows (or videos), with their covers, captions, slide counts and numbers. Use it before writing hooks for a new topic, to learn which angles and shapes people respond to. Needs APPEEKY_API_KEY; each search costs $0.01 from the user's Appeeky balance (the same search within the hour is free), so say so before the first one. Study the patterns, never copy a hook or reuse their images: they belong to their creators.", inputSchema: { query: z.string().min(2).max(120).describe("the topic in the words people search, e.g. 'morning routine', 'study tips'"), kind: z.enum(["slideshow", "video", "any"]).optional(), since: z.enum(["week", "month", "quarter", "half", "any"]).optional(), limit: z.number().int().min(1).max(40).optional() } },
    wrap(async (a: { query: string; kind?: ViralKind; since?: ViralSince; limit?: number }) => {
      const posts = await viralSearch(a.query, { kind: a.kind ?? "slideshow", since: a.since ?? "quarter", limit: a.limit ?? 20 });
      if (!posts.length) return [text("nothing found; try the words people would type into TikTok's search, or a wider since")];
      const sheet = await viralSheet(posts);
      return [
        text(viralLines(posts).join("\n")),
        json(posts.map((p, i) => ({ n: i + 1, ...p, images: p.images.slice(0, 3) }))),
        ...(sheet ? [text("Numbered covers, most liked first. Read the hook on each: its length, its promise, the number in it, who it speaks to. Then write your own for this brand."), { type: "image" as const, data: sheet.toString("base64"), mimeType: "image/jpeg" }] : []),
      ];
    }),
  );

  server.registerTool(
    "image_import",
    { description: "Bring an image into the workspace: a hit from image_search, an https URL the user gave, or a file path on this machine (e.g. a screenshot, or an image Codex/another tool generated). Returns the ref to use as a slide's image.", inputSchema: { hit: z.record(z.unknown()).optional(), url: z.string().optional(), path: z.string().optional(), license: z.string().optional(), author: z.string().optional() } },
    wrap(async (a: { hit?: Record<string, unknown>; url?: string; path?: string; license?: string; author?: string }, ws) => {
      const n = [a.hit, a.url, a.path].filter(Boolean).length;
      if (n !== 1) throw new UserError("give exactly one of hit, url or path");
      const meta = a.hit ? await importHit(ws, a.hit as unknown as ImageHit) : a.url ? await importImageFromUrl(ws, a.url, { license: a.license ?? "unknown", author: a.author }) : await importImageFromFile(ws, a.path!, { license: a.license ?? "own", author: a.author });
      return [json(meta), ...(meta.license === "unknown" ? [text("License unknown: only use it if the user owns it or has the right to post it.")] : [])];
    }),
  );

  server.registerTool(
    "image_list",
    { description: "Images already in the workspace." },
    wrap(async (_a, ws) => [json(listImages(ws))]),
  );

  server.registerTool(
    "channel_save",
    { description: "Create or change a channel: an account plan with schedule (window or fixed times, days, per_day, timezone, prepare), content rules (audience, topics, never, slide_count, bridge, brand) and design. Starts disabled.", inputSchema: { channel: channelSchema.partial().extend({ id: z.string(), name: z.string().optional() }) } },
    wrap(async (a: { channel: Record<string, unknown> & { id: string } }, ws) => {
      let base: Record<string, unknown> = { name: a.channel.id };
      try {
        base = loadChannel(ws, a.channel.id) as never;
      } catch {
        /* new */
      }
      const ch = saveChannel(ws, { ...base, ...a.channel } as never);
      return [json(ch)];
    }),
  );

  server.registerTool(
    "channel_list",
    { description: "Channels and their schedules." },
    wrap(async (_a, ws) => [json(listChannels(ws))]),
  );

  server.registerTool(
    "plan",
    { description: "Work out the next post times for enabled channels and save them. Returns the slots; due ones need a deck.", inputSchema: { days: z.number().int().min(1).max(62).optional(), channel: z.string().optional() } },
    wrap(async (a: { days?: number; channel?: string }, ws) => {
      const chans = listChannels(ws).filter((c) => c.channel && (a.channel ? c.id === a.channel : c.channel.enabled));
      if (!chans.length) throw new UserError(a.channel ? `no channel ${a.channel}` : "no enabled channels (channel_save with enabled: true)");
      const fresh = chans.flatMap((c) => planSlots(c.channel!, new Date(), a.days ?? 7));
      const all = savePlan(ws, fresh);
      return [json({ slots: all, due: dueSlots(ws) })];
    }),
  );

  server.registerTool(
    "due",
    { description: "Slots that need a deck now, with the channel's content rules. For each: brand_context, write a deck for the channel, render, look, then deck_publish with when = the slot time." },
    wrap(async (_a, ws) => {
      const due = dueSlots(ws);
      return [json(due.map((s) => ({ ...s, channel_rules: loadChannel(ws, s.channel) })))];
    }),
  );

  server.registerTool(
    "slot_assign",
    { description: "Put a deck in a planned slot (sets the deck's when and channel).", inputSchema: { channel: z.string(), at: z.string(), deck: z.string() } },
    wrap(async (a: { channel: string; at: string; deck: string }, ws) => {
      const slot = assignSlot(ws, a.channel, a.at, a.deck);
      const ch = loadChannel(ws, a.channel);
      updateDeck(ws, a.deck, { when: slot.at, channel: a.channel, ...(ch.accounts.length ? { accounts: ch.accounts } : {}), ...(ch.tiktok ? { tiktok: ch.tiktok } : {}) });
      return [json(slot)];
    }),
  );

  server.registerTool(
    "accounts_list",
    { description: "Social accounts connected in Appeeky (needs APPEEKY_API_KEY), or with service: postiz the channels connected in Postiz (needs POSTIZ_API_KEY).", inputSchema: { service: z.enum(["appeeky", "postiz"]).optional() } },
    wrap(async (a: { service?: "appeeky" | "postiz" }) => [json(await (a.service === "postiz" ? new PostizClient() : new AppeekyClient()).accounts())]),
  );

  server.registerTool(
    "deck_publish",
    {
      description:
        "Publish a rendered deck. provider: export (files to a folder), photos (macOS Photos album, post from the phone), appeeky (post or schedule with the user's APPEEKY_API_KEY), postiz (post or schedule through the user's Postiz, cloud or self-hosted, with POSTIZ_API_KEY), spec-draft (in a Spec repo: a draft file Spec sends after review). Without confirm it only shows what would happen: show that to the user, and call with confirm: true only after they agree.",
      inputSchema: { id: z.string(), provider: z.enum(["export", "photos", "appeeky", "postiz", "spec-draft"]), confirm: z.boolean().optional(), again: z.boolean().optional(), when: z.string().optional(), accounts: z.array(z.string()).optional(), out: z.string().optional() },
    },
    wrap(async (a: { id: string; provider: "export" | "photos" | "appeeky" | "postiz" | "spec-draft"; confirm?: boolean; again?: boolean; when?: string; accounts?: string[]; out?: string }, ws) => {
      if (a.out && !isInside(ws.root, a.out)) throw new UserError("over MCP, export only inside the workspace; use the CLI for other folders");
      const r = await publishDeck(ws, a.id, a);
      return [json(r)];
    }),
  );

  server.registerTool(
    "plan_show",
    { description: "The saved plan of slots." },
    wrap(async (_a, ws) => [json(readPlan(ws))]),
  );

  return server;
}

export async function startMcp() {
  const server = createServer();
  await server.connect(new StdioServerTransport());
}
