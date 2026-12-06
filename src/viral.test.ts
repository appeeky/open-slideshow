import { afterEach, describe, expect, it, vi } from "vitest";
import { viralLines, viralSearch } from "./viral.js";

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.APPEEKY_API_KEY;
});

const post = {
  id: "111",
  url: "https://www.tiktok.com/@mornings/photo/111",
  kind: "slideshow",
  caption: "3 things I do before 8am #morningroutine",
  hashtags: ["morningroutine"],
  images: ["https://cdn.example.test/1.jpg"],
  slideCount: 5,
  views: 1_200_000,
  likes: 98_000,
  comments: 300,
  shares: 500,
  saves: 200,
  engagement: 0.083,
  publishedAt: "2026-11-20T08:00:00.000Z",
  music: null,
  creator: { handle: "mornings", name: "Morning Club", followers: 12000, url: "https://www.tiktok.com/@mornings" },
};

describe("viral search", () => {
  it("needs an Appeeky key", async () => {
    await expect(viralSearch("morning routine")).rejects.toThrow(/APPEEKY_API_KEY/);
  });

  it("asks Appeeky for slideshows and lists them", async () => {
    process.env.APPEEKY_API_KEY = "ak-test";
    let asked = "";
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      asked = url;
      expect((init.headers as Record<string, string>)["x-api-key"]).toBe("ak-test");
      return new Response(JSON.stringify({ data: { posts: [post] } }), { status: 200 });
    });
    const posts = await viralSearch("morning routine", { since: "month" });
    expect(asked).toContain("/viral/search?q=morning+routine&kind=slideshow&since=month");
    expect(viralLines(posts)[0]).toBe("1. 98K likes · 1.2M views · 5 slides — 3 things I do before 8am #morningroutine  https://www.tiktok.com/@mornings/photo/111");
  });

  it("says when the balance is too low", async () => {
    process.env.APPEEKY_API_KEY = "ak-test";
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ error: { message: "Your balance is too low for a search." } }), { status: 402 }));
    await expect(viralSearch("study tips")).rejects.toThrow(/balance/);
  });
});
