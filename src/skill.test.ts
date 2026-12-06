import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createServer } from "./mcp.js";
import { SKILL, SKILL_DIR, guideText, guideTopics } from "./skill.js";
import { main } from "./cli.js";

const all = [SKILL, ...guideTopics().map((t) => guideText(t)!)].join("\n");
const tools = Object.keys((createServer() as unknown as { _registeredTools: Record<string, unknown> })._registeredTools);

describe("the skill stays in step with the code", () => {
  it("has every guide the skill's table names", () => {
    for (const t of ["brand", "writing", "templates", "images", "languages", "review", "publishing", "channels", "troubleshooting"]) expect(guideTopics(), t).toContain(t);
  });

  it("only names tools that exist", () => {
    const named = new Set([...all.matchAll(/`([a-z]+_[a-z_]+)`/g)].map((m) => m[1]!));
    const known = new Set([...tools, "default_theme", "claims_never", "claims_allowed", "words_to_avoid", "voice_examples", "one_liner", "app_store_id", "text_position", "text_style", "full_cover", "inbox_draft", "auto_music", "cover_index", "slide_edits", "strict_phrases", "per_day", "min_gap", "hours_before", "day_before", "at_post_time", "slide_count", "only_me", "own_brand", "paid_partnership", "safe_zones", "spread_days", "text_style"]);
    const unknown = [...named].filter((n) => !known.has(n));
    expect(unknown).toEqual([]);
    for (const t of ["brand_context", "deck_create", "deck_render", "deck_publish", "templates_preview", "themes_preview", "guide"]) expect(tools).toContain(t);
  });

  it("explains every lint code", () => {
    const src = ["lint.ts", "render.ts"].map((f) => readFileSync(join(SKILL_DIR, "..", "..", "src", f), "utf8")).join("\n");
    const codes = new Set([...src.matchAll(/add\("(?:error|warning)", "([a-z0-9-]+)"/g), ...src.matchAll(/code: "([a-z0-9-]+)"/g)].map((m) => m[1]!));
    expect(codes.size).toBeGreaterThan(25);
    const missing = [...codes].filter((c) => !all.includes(`\`${c}\``));
    expect(missing).toEqual([]);
  });

  it("installs the skill and its guides for Claude Code", async () => {
    const dir = mkdtempSync(join(tmpdir(), "os-agent-"));
    process.env.OPEN_SLIDESHOW_DIR = dir;
    const cwd = process.cwd();
    process.chdir(dir);
    try {
      expect(await main(["agent", "claude"])).toBe(0);
      expect(existsSync(join(dir, ".claude", "skills", "open-slideshow", "SKILL.md"))).toBe(true);
      expect(existsSync(join(dir, ".claude", "skills", "open-slideshow", "references", "review.md"))).toBe(true);
      expect(await main(["agent", "codex"])).toBe(0);
      const agents = readFileSync(join(dir, "AGENTS.md"), "utf8");
      expect(agents).toContain("call the `guide` tool");
      expect(agents).not.toContain("name: open-slideshow");
    } finally {
      process.chdir(cwd);
      delete process.env.OPEN_SLIDESHOW_DIR;
    }
  });
});
