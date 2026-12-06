import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** skills/open-slideshow in the package: next to src/ when developing, next to dist/ when installed. */
export const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "skills", "open-slideshow");

/** The instructions every agent gets: Claude Code as a skill, Codex in AGENTS.md, Cursor as a rule. */
export const SKILL = readFileSync(join(SKILL_DIR, "SKILL.md"), "utf8");

/** The detailed guides in skills/open-slideshow/references, by topic (file name without .md). */
export function guideTopics(): string[] {
  const dir = join(SKILL_DIR, "references");
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3)).sort() : [];
}

export function guideText(topic: string): string | null {
  if (!guideTopics().includes(topic)) return null;
  return readFileSync(join(SKILL_DIR, "references", `${topic}.md`), "utf8");
}
