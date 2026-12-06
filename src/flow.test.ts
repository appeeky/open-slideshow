import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import YAML from "yaml";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { newDeck, renderDeckById, updateDeck } from "./decks.js";
import { lintDeck } from "./lint.js";
import { publishDeck } from "./publish.js";
import { importImageFromFile } from "./images.js";
import { brandContext } from "./brand.js";
import { templateGallery, themeGallery } from "./gallery.js";
import { TEMPLATES, assignSlots, followsTemplate } from "./templates.js";
import { initWorkspace, loadDeck, openWorkspace, saveSettings } from "./workspace.js";

process.env.OPEN_SLIDESHOW_OFFLINE = "1";
process.env.OPEN_SLIDESHOW_CACHE = mkdtempSync(join(tmpdir(), "os-cache-"));

let photo: string;
beforeAll(async () => {
  photo = join(mkdtempSync(join(tmpdir(), "os-img-")), "p.png");
  writeFileSync(photo, await sharp({ create: { width: 900, height: 1200, channels: 3, background: { r: 90, g: 120, b: 160 } } }).png().toBuffer());
});
afterEach(() => vi.unstubAllGlobals());

const slides = (image?: string) => [
  { kind: "cover" as const, title: "3 habits that *actually* help", image },
  { kind: "tip" as const, title: "Wake up at the same time", body: "Even on weekends.", image },
  { kind: "list" as const, title: "Before bed", items: ["Dim the lights", "No phone"], image },
  { kind: "app" as const, title: "I track it with *Sleepy*", body: "Free on the App Store." },
];

async function setup() {
  const dir = mkdtempSync(join(tmpdir(), "os-ws-"));
  const ws = initWorkspace(dir, { app: { name: "Sleepy", country: "us" } } as never);
  const img = await importImageFromFile(ws, photo);
  return { dir, ws, img };
}

describe("deck flow", () => {
  it("creates, lints, renders and exports", async () => {
    const { dir, ws, img } = await setup();
    const deck = newDeck(ws, { slides: slides(img.ref), caption: "Small things, big nights.", hashtags: ["sleep", "#habits"], accounts: ["tiktok"] });
    expect(deck.id).toBe("3-habits-that-actually-help");
    expect(deck.hashtags).toEqual(["sleep", "habits"]);
    const lint = await lintDeck(ws, deck);
    expect(lint.errors).toEqual([]);
    const r = await renderDeckById(ws, deck.id);
    expect(r.files).toEqual(["01.jpg", "02.jpg", "03.jpg", "04.jpg"]);
    const meta = await sharp(join(r.dir, "01.jpg")).metadata();
    expect([meta.width, meta.height]).toEqual([1080, 1350]);
    expect(loadDeck(ws, deck.id).status).toBe("rendered");

    const preview = await publishDeck(ws, deck.id, { provider: "export" });
    expect(preview.done).toBe(false);
    const done = await publishDeck(ws, deck.id, { provider: "export", confirm: true });
    expect(done.done).toBe(true);
    expect(readFileSync(join(dir, "exports", deck.id, "caption.txt"), "utf8")).toContain("#sleep #habits");
  }, 60_000);

  it("removes renders of deleted slides and refuses stale renders", async () => {
    const { ws, img } = await setup();
    const deck = newDeck(ws, { id: "d", slides: slides(img.ref) });
    await renderDeckById(ws, "d");
    updateDeck(ws, "d", { remove: [3] });
    await expect(publishDeck(ws, "d", { provider: "export", confirm: true })).rejects.toThrow(/changed since it was rendered/);
    const r = await renderDeckById(ws, "d");
    expect(r.files).toHaveLength(3);
    expect(existsSync(join(r.dir, "04.jpg"))).toBe(false);
    void deck;
  }, 60_000);

  it("catches what would look broken", async () => {
    const { ws } = await setup();
    const s = ws.settings;
    s.brand.words_to_avoid = ["cure"];
    saveSettings(ws, s);
    const ws2 = openWorkspace(ws.root);
    const deck = newDeck(ws2, {
      id: "bad",
      theme: "magazine-cream",
      slides: [
        { kind: "tip", title: "This app will *unlock your sleep and cure insomnia" },
        { kind: "text", body: "word ".repeat(220) },
        { kind: "quote", body: "no quote" },
        { kind: "cover", title: "日本語のタイトル", image: "nope.jpg" },
        { kind: "text", body: "Привет, şeker" },
        { kind: "text", body: "ሰላም ዓለም" },
      ],
      accounts: ["instagram"],
      size: "9:16",
      caption: "#a hashtags",
      hashtags: ["a"],
    });
    const r = await lintDeck(ws2, deck);
    const codes = [...r.errors, ...r.warnings].map((i) => i.code);
    expect(codes).toContain("font-fallback");
    // Offline with an empty cache: the Japanese font cannot be fetched. Ethiopic has no font at all.
    for (const c of ["font-download", "markup", "text-overflow", "quote-empty", "image-missing", "missing-glyphs", "brand-word", "no-cover", "ig-916", "hashtags-twice"]) expect(codes, c).toContain(c);
  }, 60_000);

  it("warns when a hook was used before", async () => {
    const { ws } = await setup();
    newDeck(ws, { id: "one", theme: "clean-note", slides: [{ kind: "cover", title: "Why I *stopped* snoozing" }] });
    const two = newDeck(ws, { id: "two", theme: "clean-note", slides: [{ kind: "cover", title: "why i stopped snoozing!" }] });
    expect((await lintDeck(ws, two)).warnings.map((w) => w.code)).toContain("repeat-hook");
    const ctx = await brandContext(ws, { offline: true });
    expect(ctx.markdown).toContain("Hooks already used");
    expect(ctx.missing).toContain("tone");
  }, 60_000);

  it("checks decks against their template, and every example follows its own", async () => {
    for (const t of TEMPLATES) expect(followsTemplate(t, t.example("Sleepy").map((s) => s.kind)), t.id).toBe(true);
    const story = TEMPLATES.find((t) => t.id === "story")!;
    expect(assignSlots(story, story.example("S").map((s) => s.kind))!.map((i) => story.slots[i]!.label)).toEqual(["hook", "problem", "what I tried", "what worked", "app"]);
    const ba = TEMPLATES.find((t) => t.id === "before-after")!;
    expect(assignSlots(ba, ba.example("S").map((s) => s.kind))!.map((i) => ba.slots[i]!.label)).toEqual(["hook", "before", "after", "what changed", "app"]);
    const { ws } = await setup();
    const ok = newDeck(ws, { id: "tpl-ok", theme: "clean-note", template: "tips", slides: TEMPLATES[0]!.example("Sleepy") });
    expect((await lintDeck(ws, ok)).warnings.map((w) => w.code)).not.toContain("template-shape");
    const off = newDeck(ws, { id: "tpl-off", theme: "clean-note", template: "tips", slides: [{ kind: "cover", title: "Hi there" }, { kind: "quote", title: "A line" }] });
    expect((await lintDeck(ws, off)).warnings.map((w) => w.code)).toContain("template-shape");
    const bad = newDeck(ws, { id: "tpl-bad", theme: "clean-note", template: "nope", slides: [{ kind: "cover", title: "Hi there" }] });
    expect((await lintDeck(ws, bad)).errors.map((w) => w.code)).toContain("unknown-template");
  }, 60_000);

  it("draws the template gallery", async () => {
    const { ws } = await setup();
    const g = await templateGallery(ws, { theme: "tiktok-classic" });
    expect(existsSync(g.sheet)).toBe(true);
    expect(g.templates).toHaveLength(TEMPLATES.length);
  }, 120_000);

  it("draws the theme gallery", async () => {
    const { ws } = await setup();
    const g = await themeGallery(ws);
    expect(existsSync(g.sheet)).toBe(true);
    expect(g.themes).toHaveLength(10);
  }, 120_000);
});

describe("publishing", () => {
  it("writes a Spec draft in a Spec repo, once", async () => {
    const dir = mkdtempSync(join(tmpdir(), "os-spec-"));
    writeFileSync(join(dir, "appeeky.spec.yaml"), "version: 1\napp:\n  name: Sleepy\n");
    const ws = initWorkspace(dir);
    expect(ws.mode).toBe("spec");
    const img = await importImageFromFile(ws, photo);
    newDeck(ws, { id: "s", slides: slides(img.ref), accounts: ["tiktok"], caption: "hi", tiktok: { privacy: "public", auto_music: true } });
    await renderDeckById(ws, "s");
    const r = await publishDeck(ws, "s", { provider: "spec-draft", confirm: true });
    const draft = YAML.parse(readFileSync(join(dir, "appeeky", "social", "drafts", "s.yaml"), "utf8"));
    expect(draft.media[0]).toBe("appeeky/social/slides/decks/s/renders/01.jpg");
    expect(draft.tiktok).toMatchObject({ privacy: "public", auto_music: true, title: "3 habits that actually help" });
    expect(r.draft_file).toBe("appeeky/social/drafts/s.yaml");
    await expect(publishDeck(ws, "s", { provider: "spec-draft", confirm: true })).rejects.toThrow(/already drafted/);
    expect(() => updateDeck(ws, "s", { caption: "x" })).toThrow(/already published/);
  }, 60_000);

  it("publishes only rendered decks with a time ahead, for CI", async () => {
    const dir = mkdtempSync(join(tmpdir(), "os-spec-"));
    writeFileSync(join(dir, "appeeky.spec.yaml"), "version: 1\napp:\n  name: Sleepy\n");
    const ws = initWorkspace(dir);
    const img = await importImageFromFile(ws, photo);
    const later = new Date(Date.now() + 86_400_000).toISOString();
    newDeck(ws, { id: "timed", slides: slides(img.ref), accounts: ["tiktok"], caption: "hi", when: later });
    newDeck(ws, { id: "untimed", slides: slides(img.ref), accounts: ["tiktok"], caption: "hi" });
    newDeck(ws, { id: "draft", slides: slides(img.ref), accounts: ["tiktok"], caption: "hi", when: later });
    await renderDeckById(ws, "timed");
    await renderDeckById(ws, "untimed");
    const { main } = await import("./cli.js");
    const prev = process.env.OPEN_SLIDESHOW_DIR;
    process.env.OPEN_SLIDESHOW_DIR = dir;
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    try {
      expect(await main(["publish", "--scheduled", "--to", "spec-draft", "--yes"])).toBe(0);
    } finally {
      write.mockRestore();
      process.env.OPEN_SLIDESHOW_DIR = prev;
    }
    expect(existsSync(join(dir, "appeeky", "social", "drafts", "timed.yaml"))).toBe(true);
    expect(existsSync(join(dir, "appeeky", "social", "drafts", "untimed.yaml"))).toBe(false);
    expect(existsSync(join(dir, "appeeky", "social", "drafts", "draft.yaml"))).toBe(false);
  }, 60_000);

  it("refuses spec-draft outside Spec", async () => {
    const { ws, img } = await setup();
    newDeck(ws, { id: "x", slides: slides(img.ref), accounts: ["tiktok"] });
    await renderDeckById(ws, "x");
    await expect(publishDeck(ws, "x", { provider: "spec-draft", confirm: true })).rejects.toThrow(/Spec repo/);
  }, 60_000);

  it("posts through Appeeky with the user's key, resumes uploads, and never posts twice", async () => {
    const { ws, img } = await setup();
    newDeck(ws, { id: "p", slides: slides(img.ref), accounts: ["tiktok"], caption: "hi", hashtags: ["sleep"], when: "2099-01-01T18:00:00+03:00", tiktok: { privacy: "only_me" } });
    await renderDeckById(ws, "p");
    process.env.APPEEKY_API_KEY = "test-key";
    let uploads = 0;
    let failAt = 3;
    const posts: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      expect((init.headers as Record<string, string>)["x-api-key"]).toBe("test-key");
      const path = new URL(url).pathname;
      const ok = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200 });
      if (path.endsWith("/connect/social/accounts")) return ok([{ id: "acc1", platform: "tiktok", displayName: "@sleepy", isActive: true }]);
      if (path.endsWith("/social/media/upload")) {
        uploads++;
        if (uploads === failAt) return new Response(JSON.stringify({ error: { message: "boom" } }), { status: 500 });
        return ok({ id: `m${uploads}` });
      }
      if (path.endsWith("/social/posts")) {
        posts.push(JSON.parse(String(init.body)));
        return ok({ id: "post1" });
      }
      return new Response("{}", { status: 404 });
    });
    const preview = await publishDeck(ws, "p", { provider: "appeeky" });
    expect(preview.done).toBe(false);
    expect(uploads).toBe(0);
    await expect(publishDeck(ws, "p", { provider: "appeeky", confirm: true })).rejects.toThrow(/boom/);
    failAt = -1;
    const r = await publishDeck(ws, "p", { provider: "appeeky", confirm: true });
    expect(r.post_id).toBe("post1");
    expect(uploads).toBe(5); // 2 before the failure, the failed one, then the 2 left
    expect(posts[0]).toMatchObject({ account_ids: ["acc1"], media_ids: ["m1", "m2", "m4", "m5"], scheduled_for: "2099-01-01T15:00:00.000Z", extra: { tiktok: { privacyLevel: "SELF_ONLY" } } });
    expect(posts[0]!.content).toBe("hi\n\n#sleep");
    await expect(publishDeck(ws, "p", { provider: "appeeky", confirm: true })).rejects.toThrow(/already published|already sent/);
    delete process.env.APPEEKY_API_KEY;
  }, 60_000);

  it("schedules through Postiz: uploads, then one post per channel with each platform's settings", async () => {
    const { ws, img } = await setup();
    newDeck(ws, { id: "z", slides: slides(img.ref), accounts: ["tiktok", "instagram"], caption: "hi", when: "2099-01-01T18:00:00+03:00", tiktok: { privacy: "only_me", disclosure: "own_brand" } });
    await renderDeckById(ws, "z");
    process.env.POSTIZ_API_KEY = "pz-key";
    process.env.POSTIZ_API_URL = "https://postiz.example.test/api/public/v1/";
    let uploads = 0;
    const posts: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      expect((init.headers as Record<string, string>).Authorization).toBe("pz-key");
      expect(url.startsWith("https://postiz.example.test/api/public/v1/")).toBe(true);
      const path = new URL(url).pathname;
      const ok = (data: unknown) => new Response(JSON.stringify(data), { status: 200 });
      if (path.endsWith("/integrations"))
        return ok([
          { id: "i-tt", name: "Sleepy", identifier: "tiktok", profile: "sleepy", disabled: false },
          { id: "i-ig", name: "Sleepy", identifier: "instagram-standalone", profile: "sleepy.app", disabled: false },
          { id: "i-x", name: "Sleepy", identifier: "x", profile: "sleepy", disabled: false },
        ]);
      if (path.endsWith("/upload")) {
        uploads++;
        return ok({ id: `u${uploads}`, path: `https://uploads.example.test/${uploads}.jpg`, status: "ready" });
      }
      if (path.endsWith("/posts")) {
        posts.push(JSON.parse(String(init.body)));
        return ok([{ postId: "p-tt", integration: "i-tt" }, { postId: "p-ig", integration: "i-ig" }]);
      }
      return new Response("{}", { status: 404 });
    });
    const preview = await publishDeck(ws, "z", { provider: "postiz" });
    expect(preview.done).toBe(false);
    expect(preview.message).toMatch(/through Postiz/);
    expect(uploads).toBe(0);
    const r = await publishDeck(ws, "z", { provider: "postiz", confirm: true });
    expect(r.post_id).toBe("p-tt,p-ig");
    expect(uploads).toBe(4);
    const body = posts[0] as { type: string; date: string; posts: { integration: { id: string }; value: { content: string; image: { id: string }[] }[]; settings: Record<string, unknown> }[] };
    expect(body.type).toBe("schedule");
    expect(body.date).toBe("2099-01-01T15:00:00.000Z");
    expect(body.posts.map((p) => p.integration.id)).toEqual(["i-tt", "i-ig"]);
    expect(body.posts[0]!.value[0]!.image.map((i) => i.id)).toEqual(["u1", "u2", "u3", "u4"]);
    expect(body.posts[0]!.settings).toMatchObject({ __type: "tiktok", privacy_level: "SELF_ONLY", brand_organic_toggle: true, brand_content_toggle: false, content_posting_method: "DIRECT_POST" });
    expect(body.posts[1]!.settings).toEqual({ __type: "instagram-standalone", post_type: "post" });
    await expect(publishDeck(ws, "z", { provider: "postiz", confirm: true })).rejects.toThrow(/already sent/);
    // An account Postiz has that open-slideshow cannot post a slideshow to.
    newDeck(ws, { id: "zx", slides: slides(img.ref), accounts: ["x"], when: "2099-01-01T18:00:00+03:00" });
    await renderDeckById(ws, "zx");
    await expect(publishDeck(ws, "zx", { provider: "postiz" })).rejects.toThrow(/TikTok and Instagram only/);
    delete process.env.POSTIZ_API_KEY;
    delete process.env.POSTIZ_API_URL;
  }, 60_000);

  it("refuses times in the past or without a zone", async () => {
    const { ws, img } = await setup();
    newDeck(ws, { id: "t", slides: slides(img.ref), accounts: ["tiktok"], when: "2001-01-01T10:00:00Z" });
    await renderDeckById(ws, "t");
    process.env.APPEEKY_API_KEY = "k";
    await expect(publishDeck(ws, "t", { provider: "appeeky" })).rejects.toThrow(/past/);
    await expect(publishDeck(ws, "t", { provider: "appeeky", when: "2099-01-01T10:00:00" })).rejects.toThrow(/time zone/);
    delete process.env.APPEEKY_API_KEY;
  }, 60_000);
});

void mkdirSync;
