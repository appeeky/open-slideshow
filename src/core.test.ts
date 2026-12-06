import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { packsFor } from "./fonts.js";
import { isRtl } from "./text.js";
import { describe, expect, it } from "vitest";
import { fit, parseMarkup, wrap, markupError } from "./text.js";
import { getTheme, contrast, THEMES } from "./themes.js";
import { planSlots } from "./schedule.js";
import { channelSchema } from "./schema.js";
import { isPrivateAddress, assertPublicUrl } from "./images.js";
import { initWorkspace, openWorkspace, resolveImage, slugify, checkId } from "./workspace.js";
import { resolveAccounts } from "./publish.js";

const tmp = () => mkdtempSync(join(tmpdir(), "os-test-"));

describe("text", () => {
  it("parses accent markup and escapes", () => {
    expect(parseMarkup("a *b c* d")).toEqual([
      { text: "a ", accent: false },
      { text: "b c", accent: true },
      { text: " d", accent: false },
    ]);
    expect(parseMarkup("5\\* stars")).toEqual([{ text: "5* stars", accent: false }]);
    expect(markupError("an *open star")).toMatch(/unclosed/);
  });

  it("starts a new line at a line break and only there", () => {
    const role = getTheme("clean-note")!.body;
    const text = (l: { text: string }[]) => l.map((r) => r.text).join("");
    expect(wrap(role, "Notice it. Name it.\nThen let it pass.", 40, 900).lines.map(text)).toEqual(["Notice it. Name it.", "Then let it pass."]);
    expect(wrap(role, "One\n two three", 40, 900).lines.map(text)).toEqual(["One", "two three"]);
  });

  it("wraps within the width and keeps accents across lines", () => {
    const role = getTheme("tiktok-classic")!.display;
    const w = wrap(role, "this is *a long accented phrase* that has to wrap", 80, 500);
    expect(w.lines.length).toBeGreaterThan(1);
    expect(w.lines.flat().some((r) => r.accent && r.text.includes("long"))).toBe(true);
  });

  it("fits by shrinking and reports overflow", () => {
    const role = getTheme("tiktok-classic")!.display;
    const short = fit(role, "Short hook", { max: 120, min: 40, width: 900, height: 400, line_height: 1.1 });
    expect(short.size).toBe(120);
    const long = fit(role, "word ".repeat(200), { max: 120, min: 40, width: 900, height: 300, line_height: 1.1 });
    expect(long.overflow).toBe(true);
  });

  it("cuts words too long for a line and says so", () => {
    const role = getTheme("tiktok-classic")!.display;
    const w = wrap(role, "Donaudampfschifffahrtsgesellschaftskapitän", 120, 500);
    expect(w.broke_word).toBe(true);
  });

  it("uppercases with the locale's rules for uppercase themes", () => {
    const role = getTheme("bold-poster")!.display;
    expect(wrap(role, "straße", 80, 2000).lines[0]![0]!.text).toBe("STRASSE");
    expect(wrap(role, "şekeri bırak", 80, 2000, "tr").lines[0]![0]!.text).toBe("ŞEKERİ BIRAK");
  });
});

describe("themes", () => {
  it("has 10 themes with readable page colours", () => {
    expect(THEMES).toHaveLength(10);
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(10);
    for (const t of THEMES.filter((t) => t.design !== "photo")) expect(contrast(t.colors.fg, t.colors.bg)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("schedule", () => {
  const ch = (schedule: object) => channelSchema.parse({ id: "c", name: "c", schedule });

  it("is repeatable and keeps the minimum gap inside the window", () => {
    const c = ch({ mode: "window", per_day: 3, window: { start: "17:00", end: "21:00" }, timezone: "Europe/Istanbul", min_gap: 45 });
    const from = new Date("2026-12-07T00:00:00Z");
    const a = planSlots(c, from, 3);
    expect(planSlots(c, from, 3)).toEqual(a);
    expect(a).toHaveLength(9);
    for (let i = 1; i < 3; i++) expect(Date.parse(a[i]!.at) - Date.parse(a[i - 1]!.at)).toBeGreaterThanOrEqual(45 * 60_000);
    for (const s of a) {
      const hh = Number(s.at.slice(11, 13));
      expect(hh).toBeGreaterThanOrEqual(17);
      expect(hh).toBeLessThanOrEqual(21);
      expect(s.at.endsWith("+03:00")).toBe(true);
    }
  });

  it("spreads evenly and says so when the window is too short", () => {
    const c = ch({ per_day: 5, window: { start: "18:00", end: "19:00" }, min_gap: 45 });
    const s = planSlots(c, new Date("2026-12-07T00:00:00Z"), 1);
    expect(s).toHaveLength(5);
    expect(s[0]!.note).toMatch(/too short/);
  });

  it("moves a time that does not exist when clocks spring forward", () => {
    const c = ch({ mode: "fixed", times: ["02:30"], timezone: "America/New_York" });
    const s = planSlots(c, new Date("2026-03-08T00:00:00-05:00"), 1);
    expect(s[0]!.at).toContain("T03:30");
    expect(s[0]!.note).toMatch(/clocks change/);
  });

  it("only uses chosen days and skips past times", () => {
    const c = ch({ mode: "fixed", times: ["09:00"], days: ["mon"], timezone: "UTC", prepare: { hours_before: 2 } });
    const s = planSlots(c, new Date("2026-12-07T10:00:00Z"), 14); // Monday after 09:00
    expect(s.map((x) => x.at.slice(0, 10))).toEqual(["2026-12-14"]);
    expect(s[0]!.prepare_at).toContain("T07:00");
  });

  it("rejects unknown time zones", () => {
    expect(() => planSlots(ch({ timezone: "Mars/Olympus" }), new Date(), 1)).toThrow(/time zone/);
  });
});

describe("network safety", () => {
  it("knows private addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.0.1", "172.20.0.1", "169.254.169.254", "100.64.0.1", "::1", "fd00::1", "::ffff:127.0.0.1", "0.0.0.0"]) expect(isPrivateAddress(ip)).toBe(true);
    for (const ip of ["8.8.8.8", "151.101.1.1", "2606:4700::1111"]) expect(isPrivateAddress(ip)).toBe(false);
  });

  it("refuses http, credentials and local hosts", async () => {
    await expect(assertPublicUrl("http://example.com/a.jpg")).rejects.toThrow(/https/);
    await expect(assertPublicUrl("https://user:pw@example.com/a.jpg")).rejects.toThrow(/credentials/);
    await expect(assertPublicUrl("https://localhost/a.jpg")).rejects.toThrow(/local/);
    await expect(assertPublicUrl("https://169.254.169.254/latest")).rejects.toThrow(/private/);
    await expect(assertPublicUrl("https://[::1]/a.jpg")).rejects.toThrow(/private/);
  });
});

describe("workspace", () => {
  it("works in any folder and finds itself from a subfolder", () => {
    const dir = tmp();
    const ws = initWorkspace(dir, { app: { name: "Sleepy", country: "us" } } as never);
    expect(ws.mode).toBe("standalone");
    expect(existsSync(join(dir, "open-slideshow.yaml"))).toBe(true);
    mkdirSync(join(dir, "sub", "deeper"), { recursive: true });
    expect(openWorkspace(join(dir, "sub", "deeper")).root).toBe(ws.root);
    expect(openWorkspace(dir).settings.app.name).toBe("Sleepy");
  });

  it("switches to Spec mode and Spec wins on conflicts", () => {
    const dir = tmp();
    writeFileSync(join(dir, "appeeky.spec.yaml"), "version: 1\napp:\n  name: Spec App\nstores:\n  appStore:\n    appId: '123456789'\n");
    mkdirSync(join(dir, "appeeky", "social", "slides"), { recursive: true });
    writeFileSync(join(dir, "appeeky", "social", "slides", "open-slideshow.yaml"), "app:\n  name: Other\n  app_store_id: '999999'\n");
    const ws = openWorkspace(dir);
    expect(ws.mode).toBe("spec");
    expect(ws.dir).toBe(join(dir, "appeeky", "social", "slides"));
    expect(ws.settings.app.name).toBe("Spec App");
    expect(ws.settings.app.app_store_id).toBe("123456789");
    expect(ws.warnings.join("\n")).toMatch(/using Spec's/);
    expect(ws.warnings.join("\n")).toMatch(/social pull/);
  });

  it("stops on a broken Spec file instead of falling back", () => {
    const dir = tmp();
    writeFileSync(join(dir, "appeeky.spec.yaml"), "version: 1\napp: [\n");
    expect(() => openWorkspace(dir)).toThrow(/YAML/);
  });

  it("never resolves images outside the workspace", () => {
    const dir = tmp();
    const ws = initWorkspace(dir);
    const outside = join(tmp(), "secret.jpg");
    writeFileSync(outside, "x");
    writeFileSync(join(dir, "images", "ok.jpg"), "x");
    symlinkSync(outside, join(dir, "images", "link.jpg"));
    expect(resolveImage(ws, "ok.jpg")).toBeTruthy();
    expect(resolveImage(ws, "../../../../etc/passwd")).toBeNull();
    expect(resolveImage(ws, outside)).toBeNull();
    expect(resolveImage(ws, "link.jpg")).toBeNull();
  });

  it("makes safe ids", () => {
    expect(slugify("5 Uyku Alışkanlığı — gerçekten işe yarıyor!")).toBe("5-uyku-aliskanligi-gercekten-ise-yariyor");
    expect(slugify("🙂🙂")).toBe("deck");
    expect(() => checkId("../x")).toThrow();
    expect(() => checkId("CON")).toThrow();
    expect(() => checkId("con")).toThrow();
  });
});

describe("accounts", () => {
  const all = [
    { id: "a1", platform: "tiktok", name: "@sleepy", active: true },
    { id: "a2", platform: "tiktok", name: "@sleepy.tr", active: true },
    { id: "a3", platform: "instagram", name: "@sleepyapp", active: true },
    { id: "a4", platform: "instagram", name: "@old", active: false, problem: "needs reconnecting" },
    { id: "a5", platform: "twitter", name: "@sleepy", active: true },
  ];
  it("resolves the ways people name accounts", () => {
    expect(resolveAccounts(["instagram:@sleepyapp"], all).accounts.map((a) => a.id)).toEqual(["a3"]);
    expect(resolveAccounts(["tiktok:all"], all).accounts.map((a) => a.id)).toEqual(["a1", "a2"]);
    expect(resolveAccounts(["a2"], all).accounts.map((a) => a.id)).toEqual(["a2"]);
  });
  it("says what is wrong", () => {
    expect(resolveAccounts(["tiktok"], all).problems[0]).toMatch(/2 tiktok accounts/);
    expect(resolveAccounts(["instagram:@old"], all).problems[0]).toMatch(/reconnect/);
    expect(resolveAccounts(["@nobody"], all).problems[0]).toMatch(/no connected account/);
    expect(resolveAccounts(["twitter"], all).problems[0]).toMatch(/TikTok and Instagram only/);
  });
});

void readFileSync;

describe("other scripts", () => {
  it("picks the font each script needs, Han by the deck language", () => {
    expect(packsFor("10分で眠れる")).toEqual(["jp"]);
    expect(packsFor("我现在睡着", "zh")).toEqual(["sc"]);
    expect(packsFor("我現在睡著", "zh-TW")).toEqual(["tc"]);
    expect(packsFor("睡眠", "ja")).toEqual(["jp"]);
    expect(packsFor("잠드는 방법")).toEqual(["kr"]);
    expect(packsFor("كيف أنام")).toEqual(["ar"]);
    expect(packsFor("איך לישון")).toEqual(["he"]);
    expect(packsFor("นอนหลับ")).toEqual(["th"]);
    expect(packsFor("जल्दी सोने का तरीका")).toEqual(["hi"]);
    expect(packsFor("Plain English, şeker, Привет")).toEqual([]);
  });
  it("breaks Japanese, Korean and Thai without adding spaces", () => {
    const role = getTheme("clean-note")!.display;
    const join = (t: string) => wrap(role, t, 40, 5000).lines.map((l) => l.map((r) => r.text).join("")).join("|");
    expect(join("10分で眠れる")).toBe("10分で眠れる");
    expect(join("10분 만에")).toBe("10분 만에");
    expect(join("นิสัยเล็กๆ ที่ช่วย")).toBe("นิสัยเล็กๆ ที่ช่วย");
    expect(wrap(role, "นิสัยเล็กๆที่ช่วยให้นอนหลับสบายขึ้น", 40, 200).lines.length).toBeGreaterThan(1);
  });
  it("breaks Japanese between phrases, never inside a word or before a particle", () => {
    const role = getTheme("clean-note")!.display;
    const lines = (t: string, w: number) => wrap(role, t, 72, w, "ja").lines.map((l) => l.map((r) => r.text).join(""));
    expect(lines("朝*5分*でできる3つのこと", 380)).toEqual(["朝5分でできる", "3つのこと"]);
    expect(lines("カーテンを*すぐ開ける*", 380)).toEqual(["カーテンをすぐ", "開ける"]);
    for (const l of lines("寝る前の30分、スマホを別の部屋に置くだけ。", 380)) expect(l).not.toMatch(/^[、。をにのでがはと]/u);
  });
  it("knows which lines read right to left", () => {
    expect(isRtl("كيف أنام في 10 دقائق")).toBe(true);
    expect(isRtl("10 איך לישון")).toBe(true);
    expect(isRtl("Sleepy كيف")).toBe(false);
  });
});
