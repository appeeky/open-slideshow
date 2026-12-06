import { existsSync, readFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import YAML from "yaml";
import { brandContext } from "./brand.js";
import { newDeck, renderDeckById } from "./decks.js";
import { templateGallery, themeGallery } from "./gallery.js";
import { importImageFromFile, importImageFromUrl, searchImages } from "./images.js";
import { lintDeck } from "./lint.js";
import { publishDeck, type Provider } from "./publish.js";
import { viralLines, viralSearch, type ViralKind, type ViralSince } from "./viral.js";
import { dueSlots, planSlots, savePlan } from "./schedule.js";
import { SKILL, guideText, guideTopics } from "./skill.js";
import { THEMES } from "./themes.js";
import { TEMPLATES, shapeText } from "./templates.js";
import { initWorkspace, listChannels, listDecks, loadDeck, openWorkspace, UserError, writeAtomic } from "./workspace.js";
import { VERSION } from "./version.js";

const HELP = `open-slideshow ${VERSION}: TikTok slideshows and Instagram carousels, written by your own agent, rendered here.

Usage: open-slideshow <command> [options]

  init [--name N] [--app-store-id ID]   set up this folder (not needed in an Appeeky Spec repo)
  agent <claude|codex|cursor>           connect your coding agent (skill + MCP)
  info                                  where open-slideshow works and what is here
  brand [--json] [--offline]            what your agent knows about the app and brand
  themes [--deck ID]                    a picture of all 10 themes to pick from
  templates [--theme ID]                a picture of the slideshow shapes (tips, story, ranking…)
  new <deck.yaml|deck.json>             add a deck from a file
  list                                  decks and their status
  lint <deck>                           check a deck
  render <deck>                         render to JPEGs (decks/<deck>/renders)
  image search <query> [--provider P]   find photos (openverse, unsplash, pexels)
  image import <path|url>               bring an image in
  viral <topic> [--kind K] [--since S]  the most liked TikTok slideshows on a topic (Appeeky, $0.01)
  plan [--days N]                       next post times for enabled channels
  due                                   slots that need a deck now
  publish <deck> --to export|photos|appeeky|postiz|spec-draft [--yes] [--again] [--out DIR] [--when ISO]
  publish --scheduled --to appeeky|postiz|spec-draft [--yes]
                                        every rendered deck with a time still ahead (for CI)
  mcp                                   run the MCP server (stdio) for your agent

Env: APPEEKY_API_KEY (posting through Appeeky, viral search), UNSPLASH_ACCESS_KEY, PEXELS_API_KEY, OPEN_SLIDESHOW_DIR.`;

const out = (v: unknown) => process.stdout.write(`${typeof v === "string" ? v : JSON.stringify(v, null, 2)}\n`);

function mcpCommand(): { command: string; args: string[] } {
  return { command: "npx", args: ["-y", "@appeeky/open-slideshow", "mcp"] };
}

/** Codex and Cursor get the guides through the guide tool, not files next to the skill. */
function forOtherAgents(skill: string): string {
  return skill
    .replace(/^---[\s\S]*?---\n/, "")
    .replace("Detailed guides live next to this file in `references/`. Read the one you need, or call the `guide` tool with its topic.", "Detailed guides: call the `guide` tool with a topic.");
}

function installAgent(agent: string, root: string) {
  const mcp = mcpCommand();
  if (agent === "claude") {
    const dir = join(root, ".claude", "skills", "open-slideshow");
    writeAtomic(join(dir, "SKILL.md"), SKILL);
    for (const t of guideTopics()) writeAtomic(join(dir, "references", `${t}.md`), guideText(t)!);
    out(`Wrote .claude/skills/open-slideshow (SKILL.md and ${guideTopics().length} guides)\nNow run:\n  claude mcp add open-slideshow -- ${mcp.command} ${mcp.args.join(" ")}`);
  } else if (agent === "codex") {
    const file = join(root, "AGENTS.md");
    const marker = "<!-- open-slideshow -->";
    const body = forOtherAgents(SKILL);
    const existing = existsSync(file) ? readFileSync(file, "utf8") : "";
    const next = existing.includes(marker) ? existing.replace(new RegExp(`${marker}[\\s\\S]*?${marker}`), `${marker}\n${body}\n${marker}`) : `${existing}${existing ? "\n\n" : ""}${marker}\n${body}\n${marker}\n`;
    writeAtomic(file, next);
    out(`Wrote the open-slideshow section in AGENTS.md\nAdd to ~/.codex/config.toml:\n\n[mcp_servers.open-slideshow]\ncommand = "${mcp.command}"\nargs = [${mcp.args.map((a) => `"${a}"`).join(", ")}]`);
  } else if (agent === "cursor") {
    writeAtomic(join(root, ".cursor", "rules", "open-slideshow.mdc"), `---\ndescription: open-slideshow slideshows\nalwaysApply: false\n---\n${forOtherAgents(SKILL)}`);
    const file = join(root, ".cursor", "mcp.json");
    const cfg = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as { mcpServers?: Record<string, unknown> }) : {};
    cfg.mcpServers = { ...(cfg.mcpServers ?? {}), "open-slideshow": mcp };
    writeAtomic(file, `${JSON.stringify(cfg, null, 2)}\n`);
    out("Wrote .cursor/rules/open-slideshow.mdc and .cursor/mcp.json");
  } else throw new UserError("agent: claude, codex or cursor");
}

export async function main(argv = process.argv.slice(2)): Promise<number> {
  const [cmd, ...rest] = argv;
  if (!cmd || cmd === "help" || cmd === "--help" || cmd === "-h") {
    out(HELP);
    return 0;
  }
  if (cmd === "--version" || cmd === "-v") {
    out(VERSION);
    return 0;
  }
  if (cmd === "mcp") {
    const { startMcp } = await import("./mcp.js");
    await startMcp();
    return -1; // keep running
  }
  const { values: o, positionals: p } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      json: { type: "boolean" },
      offline: { type: "boolean" },
      name: { type: "string" },
      "app-store-id": { type: "string" },
      deck: { type: "string" },
      theme: { type: "string" },
      provider: { type: "string" },
      to: { type: "string" },
      yes: { type: "boolean" },
      again: { type: "boolean" },
      out: { type: "string" },
      when: { type: "string" },
      kind: { type: "string" },
      since: { type: "string" },
      days: { type: "string" },
      scheduled: { type: "boolean" },
    },
  });
  const dir = process.env.OPEN_SLIDESHOW_DIR ?? process.cwd();
  try {
    switch (cmd) {
      case "init": {
        const ws = initWorkspace(dir, { app: { name: o.name, app_store_id: o["app-store-id"], country: "us" } } as never);
        out(`open-slideshow is ready in ${ws.dir} (${ws.mode === "spec" ? "Appeeky Spec repo" : "standalone"}).\nNext: open-slideshow agent claude|codex|cursor, then ask your agent for a slideshow.`);
        return 0;
      }
      case "agent":
        installAgent(p[0] ?? "", openWorkspace(dir).root);
        return 0;
      case "info": {
        const ws = openWorkspace(dir);
        out({ mode: ws.mode, root: ws.root, dir: ws.dir, initialized: ws.initialized, app: ws.settings.app, warnings: ws.warnings, decks: listDecks(ws).length, channels: listChannels(ws).length });
        return 0;
      }
      case "brand": {
        const ctx = await brandContext(openWorkspace(dir), { offline: o.offline });
        out(o.json ? ctx : ctx.markdown);
        return 0;
      }
      case "themes": {
        const g = await themeGallery(openWorkspace(dir), { deck: o.deck });
        out(THEMES.map((t) => `${t.id.padEnd(16)} ${t.description}`).join("\n"));
        out(`\nPicture: ${g.sheet}`);
        return 0;
      }
      case "templates": {
        const g = await templateGallery(openWorkspace(dir), { theme: o.theme });
        out(TEMPLATES.map((t) => `${t.id.padEnd(14)} ${t.description}\n${"".padEnd(14)} ${shapeText(t)}`).join("\n"));
        out(`\nPicture: ${g.sheet}`);
        return 0;
      }
      case "new": {
        const file = p[0];
        if (!file || !existsSync(file)) throw new UserError("new <deck.yaml|deck.json>");
        const raw = readFileSync(file, "utf8");
        const deck = newDeck(openWorkspace(dir), file.endsWith(".json") ? JSON.parse(raw) : YAML.parse(raw));
        out(`created deck ${deck.id}`);
        return 0;
      }
      case "list":
        out(listDecks(openWorkspace(dir)).map((d) => `${d.id.padEnd(40)} ${d.error ? `ERROR ${d.error.split("\n")[0]}` : `${d.deck!.status.padEnd(9)} ${d.deck!.theme}`}`).join("\n") || "no decks yet");
        return 0;
      case "lint": {
        const ws = openWorkspace(dir);
        const r = await lintDeck(ws, loadDeck(ws, p[0] ?? ""));
        for (const e of r.errors) out(`error   ${e.message}`);
        for (const w of r.warnings) out(`warning ${w.message}`);
        out(r.ok ? "ok" : `${r.errors.length} error(s)`);
        return r.ok ? 0 : 1;
      }
      case "render": {
        const r = await renderDeckById(openWorkspace(dir), p[0] ?? "");
        for (const e of r.lint.errors) out(`error   ${e.message}`);
        for (const w of r.lint.warnings) out(`warning ${w.message}`);
        out(`rendered ${r.files.length} slides to ${r.dir} (sheet: ${join(r.dir, r.sheet)})`);
        return r.lint.ok ? 0 : 1;
      }
      case "image": {
        const ws = openWorkspace(dir);
        if (p[0] === "search") {
          const hits = await searchImages(p.slice(1).join(" "), { provider: o.provider as never, orientation: "portrait" });
          out(hits.map((h, i) => `${i + 1}. ${h.url}  (${h.license}${h.author ? `, ${h.author}` : ""})`).join("\n") || "nothing found");
          return 0;
        }
        if (p[0] === "import" && p[1]) {
          mkdirSync(join(ws.dir, "images"), { recursive: true });
          const m = /^https:\/\//.test(p[1]) ? await importImageFromUrl(ws, p[1]) : await importImageFromFile(ws, resolve(p[1]));
          out(`imported as ${m.ref} (${m.width}×${m.height})`);
          return 0;
        }
        throw new UserError("image search <query> | image import <path|url>");
      }
      case "viral": {
        if (!p.length) throw new UserError("viral <topic> [--kind slideshow|video|any] [--since week|month|quarter|half|any]");
        const posts = await viralSearch(p.join(" "), { kind: (o.kind as ViralKind) ?? "slideshow", since: (o.since as ViralSince) ?? "quarter" });
        out(viralLines(posts).join("\n") || "nothing found");
        return 0;
      }
      case "plan": {
        const ws = openWorkspace(dir);
        const chans = listChannels(ws).filter((c) => c.channel?.enabled);
        if (!chans.length) throw new UserError("no enabled channels");
        const slots = savePlan(ws, chans.flatMap((c) => planSlots(c.channel!, new Date(), Number(o.days ?? 7))));
        out(slots.map((s) => `${s.at}  ${s.channel.padEnd(20)} ${s.deck ?? "(needs a deck)"}${s.note ? `  ${s.note}` : ""}`).join("\n"));
        return 0;
      }
      case "due": {
        const due = dueSlots(openWorkspace(dir));
        out(due.length ? due.map((s) => `${s.at}  ${s.channel}`).join("\n") : "nothing due");
        return 0;
      }
      case "publish": {
        const provider = (o.to ?? o.provider) as Provider | undefined;
        if (!provider || !["export", "photos", "appeeky", "postiz", "spec-draft"].includes(provider)) throw new UserError("publish <deck> --to export|photos|appeeky|postiz|spec-draft");
        if (o.scheduled) {
          // For CI: the decks a person already approved (merged) with a time still ahead. Never "post now".
          if (p[0]) throw new UserError("publish --scheduled takes no deck; it publishes every rendered deck with a time");
          if (!["appeeky", "postiz", "spec-draft"].includes(provider)) throw new UserError("publish --scheduled works with --to appeeky, postiz or spec-draft");
          const ws = openWorkspace(dir);
          const soon = Date.now() + 2 * 60_000;
          const ready = listDecks(ws).filter((d) => d.deck && d.deck.status === "rendered" && d.deck.when && Date.parse(d.deck.when) > soon);
          if (!ready.length) {
            out("nothing to schedule");
            return 0;
          }
          let failed = 0;
          for (const d of ready) {
            try {
              const r = await publishDeck(ws, d.id, { provider, confirm: o.yes });
              out(`${d.id}: ${r.done ? r.message : `would schedule for ${d.deck!.when} (add --yes)`}`);
            } catch (e) {
              failed++;
              process.stderr.write(`${d.id}: ${(e as Error).message}\n`);
            }
          }
          return failed ? 1 : 0;
        }
        const r = await publishDeck(openWorkspace(dir), p[0] ?? "", { provider, confirm: o.yes, again: o.again, out: o.out ? resolve(o.out) : undefined, when: o.when });
        out(r.done ? r.message : `${JSON.stringify(r.preview, null, 2)}\n${r.message.replace("call again with confirm", "add --yes")}`);
        return 0;
      }
      default:
        throw new UserError(`unknown command "${cmd}"\n\n${HELP}`);
    }
  } catch (e) {
    process.stderr.write(`${e instanceof UserError ? e.message : (e as Error).stack ?? String(e)}\n`);
    return 1;
  }
}
