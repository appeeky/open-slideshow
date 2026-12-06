import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import YAML from "yaml";
import { beforeAll, describe, expect, it } from "vitest";
import { brandContext, specListing, usedHooks } from "./brand.js";
import { colorsIn, fontsIn, logoIn, proposeColors, themeForFonts } from "./brandkit.js";
import { newDeck, renderDeckById } from "./decks.js";
import { collectIdeas, readIdeas, updateIdea } from "./ideas.js";
import { importImageFromFile, setImageLicense } from "./images.js";
import { lintDeck } from "./lint.js";
import { previewDeck } from "./preview.js";
import { tiktokIssues, tiktokZones } from "./readability.js";
import { experimentVerdict, hookTraits, insights, recordResult, syncResults } from "./results.js";
import { seriesLabel } from "./render.js";
import { specScreenshotFiles } from "./screenshots.js";
import { contrast } from "./themes.js";
import { hookTest, listSeries, repostDeck, seriesNext, translateDeck } from "./variants.js";
import { videoArgs } from "./video.js";
import { initWorkspace, loadDeck, openWorkspace, saveDeck, type Workspace } from "./workspace.js";
import type { Deck } from "./schema.js";

process.env.OPEN_SLIDESHOW_OFFLINE = "1";
process.env.OPEN_SLIDESHOW_CACHE = mkdtempSync(join(tmpdir(), "os-cache-"));

let photo: string;
let bright: string;
let shot: string;
beforeAll(async () => {
  const d = mkdtempSync(join(tmpdir(), "os-img-"));
  photo = join(d, "p.png");
  bright = join(d, "bright.png");
  shot = join(d, "shot.png");
  writeFileSync(photo, await sharp({ create: { width: 900, height: 1200, channels: 3, background: { r: 60, g: 70, b: 90 } } }).png().toBuffer());
  writeFileSync(bright, await sharp({ create: { width: 900, height: 1200, channels: 3, background: { r: 250, g: 248, b: 240 } } }).png().toBuffer());
  writeFileSync(shot, await sharp({ create: { width: 1179, height: 2556, channels: 3, background: { r: 240, g: 240, b: 255 } } }).png().toBuffer());
});

const base = (title = "3 habits that *actually* help") => [
  { kind: "cover" as const, title },
  { kind: "tip" as const, title: "Wake up at the same time", body: "Even on weekends." },
  { kind: "tip" as const, title: "No phone in bed", body: "Charge it in the kitchen." },
  { kind: "app" as const, title: "I track it with *Sleepy*", body: "Free on the App Store." },
];

function standalone(): Workspace {
  return initWorkspace(mkdtempSync(join(tmpdir(), "os-ws-")), { app: { name: "Sleepy", country: "us" } } as never);
}

/** A small Appeeky Spec repo, the way `appeeky-spec` writes it. */
function specRepo(): string {
  const root = mkdtempSync(join(tmpdir(), "os-spec-"));
  const w = (rel: string, body: string) => {
    mkdirSync(join(root, rel, ".."), { recursive: true });
    writeFileSync(join(root, rel), body);
  };
  w("appeeky.spec.yaml", "version: 1\napp:\n  name: Sleep Sounds\n  primaryLocale: en-US\nstores:\n  appStore:\n    appId: \"1234567890\"\n");
  w("appeeky/store/app-store/en-US.yaml", 'name: "Sleep Sounds: Rain & Ocean"\nsubtitle: White, brown noise for baby\ndescription: |-\n  Fall asleep faster.\n\n  • 60+ sounds you can mix\n  • Timer that fades out gently\n');
  w("appeeky/store/app-store/tr.yaml", "name: Uyku Sesleri\n");
  w("appeeky/playbook.md", "# Playbook\n\n- 2026-10-08, app-store, en-US subtitle: Lead with baby sleep → day 14 won\n- Brand colour: #5b4bff\n");
  w("appeeky/reviews/app-store/2026-11.jsonl", [JSON.stringify({ id: "1", store: "app-store", rating: 2, title: "Fan sounds", body: "I wish you would add fan sounds, the only thing missing for me.", date: "2026-11-02" }), JSON.stringify({ id: "2", store: "app-store", rating: 5, title: "Saved my nights", body: "My baby sleeps through the night with the rain sound, I can finally rest too.", date: "2026-11-03" })].join("\n"));
  w("appeeky/social/comments.jsonl", [JSON.stringify({ id: "c1", text: "Does it work offline on a plane?", at: "2026-11-04" }), JSON.stringify({ id: "c2", text: "Thanks!", own: true })].join("\n"));
  w("appeeky/social/posts.jsonl", JSON.stringify({ id: "post-1", status: "published", text: "Old hook from Spec\nmore", createdAt: "2026-10-01T10:00:00Z", platforms: [{ platform: "tiktok", publishedAt: "2026-10-01T10:00:00Z", metrics: { views: 4200, likes: 300, saves: 40 } }] }));
  w("appeeky/screenshots/app-store/en-US/APP_IPHONE_67/01.png", "");
  return root;
}

describe("Spec repos", () => {
  it("reads the listing from the store yaml and hooks from posts.jsonl text", () => {
    const ws = openWorkspace(specRepo());
    expect(ws.spec!.locales).toEqual(["en-US", "tr"]);
    expect(specListing(ws)).toContain("Sleep Sounds: Rain & Ocean");
    expect(specListing(ws)).toContain("60+ sounds");
    expect(usedHooks(ws).map((h) => h.hook)).toContain("Old hook from Spec");
  });

  it("finds the app's screenshots in the repo", async () => {
    const root = specRepo();
    writeFileSync(join(root, "appeeky/screenshots/app-store/en-US/APP_IPHONE_67/01.png"), readFileSync(shot));
    expect(specScreenshotFiles(openWorkspace(root))).toEqual([join(root, "appeeky/screenshots/app-store/en-US/APP_IPHONE_67/01.png")]);
  });

  it("collects ideas from comments, reviews, the listing and the playbook, once", async () => {
    const ws = openWorkspace(specRepo());
    const r = await collectIdeas(ws, { offline: true });
    const sources = r.added.map((i) => i.source);
    expect(sources[0]).toBe("comment");
    expect(sources).toEqual(expect.arrayContaining(["comment", "review", "listing", "playbook"]));
    expect(r.added.find((i) => i.source === "review")!.evidence).toContain("fan sounds");
    expect((await collectIdeas(ws, { offline: true })).added).toEqual([]);
    const first = readIdeas(ws)[0]!;
    expect(updateIdea(ws, first.id, { status: "used", deck: "x" }).status).toBe("used");
    expect(YAML.parse(readFileSync(join(ws.dir, "ideas.yaml"), "utf8")).ideas[0].status).toBe("used");
  });

  it("syncs results of Spec drafts from posts.jsonl once Spec sent them", async () => {
    const root = specRepo();
    const ws = openWorkspace(root);
    const deck = newDeck(ws, { id: "rain", slides: base() });
    mkdirSync(join(root, "appeeky/social/drafts"), { recursive: true });
    writeFileSync(join(root, "appeeky/social/drafts/rain.yaml"), YAML.stringify({ accounts: ["tiktok"], text: "x", status: "sent", postId: "post-1" }));
    saveDeck(ws, { ...deck, status: "published", published: [{ provider: "spec-draft", at: "2026-10-01T09:00:00Z", render_hash: "h", draft_file: "appeeky/social/drafts/rain.yaml" }] });
    const r = await syncResults(ws);
    expect(r.updated).toEqual([{ deck: "rain", source: "spec", platform: "tiktok", metrics: { views: 4200, likes: 300, saves: 40 } }]);
    expect(loadDeck(ws, "rain").results).toHaveLength(1);
    await syncResults(ws);
    expect(loadDeck(ws, "rain").results).toHaveLength(1);
  });
});

describe("learning from results", () => {
  function published(ws: Workspace, id: string, title: string, views: number, extra: Partial<Deck> = {}) {
    const d = newDeck(ws, { id, slides: base(title), ...extra });
    saveDeck(ws, { ...d, status: "published", published: [{ provider: "export", at: "2026-09-01T18:30:00Z", render_hash: "h" }] });
    recordResult(ws, id, { platform: "tiktok", views, likes: Math.round(views / 10) });
  }

  it("finds what beats the median and what is worth posting again", () => {
    const ws = standalone();
    published(ws, "a", "5 sleep mistakes you make", 9000, { template: "mistakes" });
    published(ws, "b", "4 sleep mistakes nobody mentions", 7000, { template: "mistakes" });
    published(ws, "c", "How my nights changed after a very long and boring year", 900, { template: "story" });
    published(ws, "d", "Why I stopped trying so hard to sleep and what I learned", 1100, { template: "story" });
    const r = insights(ws, new Date("2026-12-01T00:00:00Z"));
    expect(r.measured).toBe(4);
    const mistakes = r.groups.find((g) => g.by === "template" && g.value === "mistakes")!;
    expect(mistakes.lift).toBeGreaterThan(1.5);
    expect(r.groups.find((g) => g.value === "number in the hook")!.lift).toBeGreaterThan(1);
    expect(r.markdown).toContain("Do more of");
    expect(r.repost_candidates.map((c) => c.deck)).toEqual(["a", "b"]);
  });

  it("syncs decks posted through Appeeky with the API's analytics shape", async () => {
    const ws = standalone();
    const d = newDeck(ws, { id: "ap", slides: base() });
    saveDeck(ws, { ...d, status: "published", published: [{ provider: "appeeky", at: "2026-11-01T10:00:00Z", render_hash: "h", post_id: "p-1" }] });
    // GET /v1/social/posts/:id/analytics → { analytics: SocialPostAnalyticsItem[] }; Instagram reports impressions.
    const r = await syncResults(ws, async (id) => {
      expect(id).toBe("p-1");
      return [
        { platform: "tiktok", platformPostId: "7", analytics: { likes: 12, comments: 1, shares: 0, reposts: 0, impressions: 0, clicks: 0, views: 840, reach: 0, saves: 3 }, capturedAt: null, error: null },
        { platform: "instagram", platformPostId: "8", analytics: { likes: 5, impressions: 300, saves: 1, extra: { x: 1 } }, capturedAt: null, error: null },
      ] as never;
    });
    expect(r.updated.map((u) => [u.platform, u.metrics.views])).toEqual([["tiktok", 840], ["instagram", 300]]);
  });

  it("describes hooks and calls hook tests only with enough views", () => {
    expect(hookTraits("POV: it's 3am and you're awake?")).toEqual(expect.arrayContaining(["number in the hook", "question hook", "POV hook", "speaks to 'you'"]));
    expect(experimentVerdict([{ deck: "a", hook: "x", views: 100 }, { deck: "b", hook: "y", views: 90 }]).winner).toBeUndefined();
    expect(experimentVerdict([{ deck: "a", hook: "x", views: 2000 }, { deck: "b", hook: "y", views: 900 }]).winner).toBe("a");
    expect(experimentVerdict([{ deck: "a", hook: "x", views: 1000 }, { deck: "b", hook: "y", views: 950 }]).verdict).toContain("no clear winner");
    expect(experimentVerdict([{ deck: "a", hook: "x", views: 1000 }, { deck: "b", hook: "y" }]).verdict).toContain("waiting");
  });

  it("keeps numbers for posted decks only and counts a hook test's design once", () => {
    const ws = standalone();
    newDeck(ws, { id: "draft", slides: base() });
    expect(() => recordResult(ws, "draft", { views: 10 })).toThrow(/not published/);
    newDeck(ws, { id: "t", slides: base("5 sleep mistakes you make"), template: "mistakes" });
    const [a, b] = hookTest(ws, "t", ["Why is sleep so hard for me"]);
    for (const [d, views] of [[a!, 2000], [b!, 500]] as const) {
      saveDeck(ws, { ...loadDeck(ws, d.id), status: "published", published: [{ provider: "export", at: "2026-09-02T18:30:00Z", render_hash: "h" }] });
      recordResult(ws, d.id, { platform: "tiktok", views });
    }
    published(ws, "s", "My nights after one boring year", 1000, { template: "story" });
    const mistakes = insights(ws, new Date("2026-12-01T00:00:00Z")).groups.find((g) => g.by === "template" && g.value === "mistakes");
    // One deck in a group is not shown; counted twice, the variant would have made it two.
    expect(mistakes).toBeUndefined();
  });

  it("adds what worked to the brand context", async () => {
    const ws = standalone();
    published(ws, "a", "5 sleep mistakes you make", 9000);
    published(ws, "b", "My nights after one boring year", 1000);
    const ctx = await brandContext(ws, { offline: true });
    expect(ctx.markdown).toContain("## What worked");
  });
});

describe("new decks from old ones", () => {
  it("makes hook test variants that differ only in the cover", () => {
    const ws = standalone();
    newDeck(ws, { id: "habits", slides: base(), when: "2026-12-20T18:00:00+03:00" });
    const decks = hookTest(ws, "habits", ["The habit that fixed my *mornings*", "Stop doing this before bed"], { spread_days: 2 });
    expect(decks.map((d) => [d.id, d.variant])).toEqual([
      ["habits", "a"],
      ["habits-b", "b"],
      ["habits-c", "c"],
    ]);
    expect(decks[1]!.slides[1]).toEqual(decks[0]!.slides[1]);
    expect(decks[2]!.when).toBe("2026-12-24T18:00:00+03:00");
    expect(() => hookTest(ws, "habits", ["3 habits that *actually* help"])).toThrow(/different/);
  });

  it("links parts of a series and labels the cover", async () => {
    const ws = standalone();
    newDeck(ws, { id: "sleep", slides: base() });
    const p2 = seriesNext(ws, "sleep", base("Part two: the *evening*"), { of: 3 });
    expect(p2.series).toEqual({ id: "sleep", part: 2, of: 3 });
    seriesNext(ws, p2.id, base("Part three: the *night*"));
    expect(() => seriesNext(ws, p2.id, base("Part four"))).toThrow(/3 parts/);
    expect(listSeries(ws)[0]!.parts.map((p) => p.part)).toEqual([1, 2, 3]);
    expect(seriesLabel({ id: "s", part: 2, of: 3 })).toBe("Part 2/3");
    expect(seriesLabel({ id: "s", part: 2, label: "Bölüm {part}" })).toBe("Bölüm 2");
    const r = await renderDeckById(ws, p2.id);
    expect(r.files).toHaveLength(4);
  }, 60_000);

  it("translates slide by slide and keeps the images", async () => {
    const ws = standalone();
    const img = await importImageFromFile(ws, photo);
    newDeck(ws, { id: "habits", slides: base().map((s) => ({ ...s, image: img.ref })) });
    const tr = translateDeck(ws, "habits", "tr", { slides: [{ title: "Gerçekten işe yarayan *3 alışkanlık*" }, { title: "Her gün aynı saatte kalk", body: "Hafta sonu bile." }, { title: "Yatakta telefon yok", body: "Mutfakta şarj et." }, { title: "*Sleepy* ile takip ediyorum", body: "App Store'da ücretsiz." }] });
    expect(tr.id).toBe("habits-tr");
    expect(tr.language).toBe("tr");
    expect(tr.slides.every((s) => s.image === img.ref)).toBe(true);
    expect(tr.translation_of).toBe("habits");
    expect(() => translateDeck(ws, "habits", "de", { slides: [{ title: "x" }] })).toThrow(/4/);
  });

  it("reposts only after a while and only with a new hook", () => {
    const ws = standalone();
    const d = newDeck(ws, { id: "habits", slides: base() });
    saveDeck(ws, { ...d, status: "published", published: [{ provider: "export", at: "2026-10-01T10:00:00Z", render_hash: "h" }] });
    expect(() => repostDeck(ws, "habits", "A brand new hook", { now: new Date("2026-10-10T00:00:00Z") })).toThrow(/wait 30 days/);
    expect(() => repostDeck(ws, "habits", "3 habits that *actually* help", { now: new Date("2026-12-01T00:00:00Z") })).toThrow(/used before/);
    const r = repostDeck(ws, "habits", "The 2 habits I never skip", { now: new Date("2026-12-01T00:00:00Z"), order: [0, 2, 1, 3] });
    expect(r.repost_of).toBe("habits");
    expect(r.slides[1]!.title).toBe("No phone in bed");
  });
});

describe("readability and screenshots", () => {
  it("flags lines under TikTok's buttons", () => {
    const zones = tiktokZones("9:16");
    expect(zones[0]!.x0).toBe(940);
    expect(tiktokIssues([{ x0: 84, y0: 1000, x1: 990, y1: 1080 }], "9:16", 2)[0]!.code).toBe("tiktok-ui");
    expect(tiktokIssues([{ x0: 200, y0: 1000, x1: 880, y1: 1080 }], "9:16", 2)).toEqual([]);
  });

  it("warns about a bright photo behind soft-shadow words", async () => {
    const ws = standalone();
    const img = await importImageFromFile(ws, bright);
    newDeck(ws, { id: "bright", theme: "soft-shadow", slides: [{ kind: "cover", title: "Bright photo, white words", image: img.ref }, { kind: "text", body: "Second", image: img.ref }] });
    const r = await renderDeckById(ws, "bright");
    expect(r.lint.warnings.map((w) => w.code)).toContain("photo-contrast");
    expect(existsSync(join(r.dir, "sheet-safe.jpg"))).toBe(true);
  }, 60_000);

  it("renders a screenshot inside a phone and needs the screenshot", async () => {
    const ws = standalone();
    const img = await importImageFromFile(ws, shot);
    newDeck(ws, { id: "shot", theme: "clean-note", slides: [{ kind: "cover", title: "The screen that does it" }, { kind: "screenshot", title: "Mix *rain* and *fan*", image: img.ref }] });
    const r = await renderDeckById(ws, "shot");
    expect(r.lint.errors).toEqual([]);
    const px = await sharp(join(r.dir, "02.jpg")).extract({ left: 520, top: 900, width: 40, height: 40 }).stats();
    expect(px.channels[0]!.mean).toBeGreaterThan(200);
    newDeck(ws, { id: "noshot", slides: [{ kind: "cover", title: "x" }, { kind: "screenshot", title: "where" }] });
    expect((await lintDeck(ws, loadDeck(ws, "noshot"))).errors.map((e) => e.code)).toContain("screenshot-empty");
  }, 60_000);
});

describe("licenses", () => {
  it("lets a deck with an unknown-license image render but not post", async () => {
    const ws = standalone();
    const img = await importImageFromFile(ws, photo, { license: "unknown" });
    const deck = newDeck(ws, { id: "lic", slides: base().map((s) => ({ ...s, image: img.ref })) });
    expect((await lintDeck(ws, deck)).warnings.map((w) => w.code)).toContain("license-unknown");
    expect((await lintDeck(ws, deck, { publishing: true })).errors.map((e) => e.code)).toContain("license-unknown");
    setImageLicense(ws, img.ref, "licensed");
    expect((await lintDeck(ws, deck, { publishing: true })).errors.map((e) => e.code)).not.toContain("license-unknown");
    expect(() => setImageLicense(ws, img.ref, "free")).toThrow(/one of/);
  });
});

describe("brand kit", () => {
  const html = `<html><head><meta name="theme-color" content="#5B4BFF"><link rel="apple-touch-icon" sizes="180x180" href="/icon-180.png">
    <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;700&display=swap" rel="stylesheet">
    <style>:root{--brand-primary:#5b4bff;--bg:#fafafa} body{background:#fafafa;color:#121212;font-family:"DM Sans",sans-serif} a{color:#5b4bff}</style></head></html>`;

  it("reads colours, fonts and the logo, and keeps text readable", () => {
    expect(colorsIn(html)[0]!.hex).toBe("#5b4bff");
    expect(fontsIn(html)).toEqual(["DM Sans"]);
    expect(logoIn(html, "https://example.com/app")).toBe("https://example.com/icon-180.png");
    const { colors } = proposeColors(colorsIn(html).map((c) => c.hex));
    expect(colors.accent).toBe("#5b4bff");
    expect(contrast(colors.fg, colors.bg)).toBeGreaterThanOrEqual(4.5);
    expect(themeForFonts(["DM Sans"])!.theme).toBe("clean-note");
    expect(themeForFonts(["Playfair Display"])!.theme).toBe("editorial-ink");
  });
});

describe("preview and video", () => {
  it("writes a phone preview page and a GIF", async () => {
    const ws = standalone();
    newDeck(ws, { id: "prev", slides: base(), caption: "Small things <3" });
    await renderDeckById(ws, "prev");
    const r = await previewDeck(ws, "prev", { gif: true });
    const page = readFileSync(r.html, "utf8");
    expect(page).toContain('src="01.jpg"');
    expect(page).toContain("Small things &lt;3");
    const gif = await sharp(r.gif!, { animated: true }).metadata();
    expect(gif.pages).toBe(4);
  }, 60_000);

  it("builds ffmpeg arguments that fade between slides", () => {
    const args = videoArgs(["/r/01.jpg", "/r/02.jpg", "/r/03.jpg"], "/r/video.mp4", { seconds: 2.5, fade: 0.5, size: "9:16", background: "#111111" });
    const graph = args[args.indexOf("-filter_complex") + 1]!;
    expect(graph).toContain("pad=1080:1920");
    expect(graph).toContain("xfade=transition=fade:duration=0.50:offset=2.50[x1]");
    expect(graph).toContain("offset=5.00[v]");
    expect(args.at(-1)).toBe("/r/video.mp4");
    const cut = videoArgs(["/a.jpg", "/b.jpg"], "/o.mp4", { seconds: 2, fade: 0, size: "4:5", background: "#ffffff" });
    expect(cut[cut.indexOf("-filter_complex") + 1]).toContain("concat=n=2");
    const one = videoArgs(["/a.jpg"], "/o.mp4", { seconds: 2, fade: 0, size: "4:5", background: "#ffffff" });
    expect(one[one.indexOf("-filter_complex") + 1]).toContain("[s0]null[v]");
  });
});
