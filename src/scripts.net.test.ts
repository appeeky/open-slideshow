// Downloads the Japanese, Arabic, Hebrew and Thai fonts once: run with OPEN_SLIDESHOW_NET=1.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ensureScriptFonts } from "./fonts.js";
import { shapeLine } from "./shape.js";
import { laySlide, rasterize } from "./render.js";
import { getTheme } from "./themes.js";
import { deckSchema } from "./schema.js";

process.env.OPEN_SLIDESHOW_CACHE ??= mkdtempSync(join(tmpdir(), "os-net-"));
const net = process.env.OPEN_SLIDESHOW_NET === "1";

describe.skipIf(!net)("other scripts, with the fonts downloaded", () => {
  it("joins Arabic, keeps its dots and orders words right to left", async () => {
    expect(await ensureScriptFonts("كيف أنام في", "ar")).toEqual([]);
    const role = getTheme("clean-note")!.display;
    const line = shapeLine(role, [{ text: "كيف أنام في 10", accent: false }], 60, "ar");
    expect(line.rtl).toBe(true);
    // "10" is drawn by the theme's font, left of the Arabic words.
    const digits = line.glyphs.filter((g) => g.x < 80);
    expect(digits.length).toBeGreaterThanOrEqual(2);
    // The two dots under ي are their own glyphs: the shaper keeps them.
    expect(line.glyphs.length).toBeGreaterThan("كيف أنام في 10".replace(/\s/g, "").length);
  }, 120_000);

  it("renders every script without layout issues", async () => {
    const cases: [string, string][] = [["ja", "10分で眠れる方法"], ["ar", "كيف أنام في *10 دقائق*"], ["he", "איך אני נרדם *תוך 10 דקות*"], ["th", "วิธี*หลับใน 10 นาที*"], ["ko", "10분 만에 *잠드는* 방법"], ["hi", "10 मिनट में *सोने* का तरीका"]];
    for (const [lang, title] of cases) {
      const deck = deckSchema.parse({ id: "x", language: lang, slides: [{ kind: "cover", title }] });
      const ctx = { theme: getTheme("highlight-box")!, size: deck.size, brand: { name: "Sleepy" }, resolveImage: () => null, locale: lang };
      const laid = await laySlide(ctx, { deck, slide: deck.slides[0]!, index: 0, tipNumber: undefined });
      expect(laid.issues.filter((i) => i.level === "error"), lang).toEqual([]);
      expect((await rasterize(laid.tree, deck.size)).length).toBeGreaterThan(10_000);
    }
  }, 300_000);
});
