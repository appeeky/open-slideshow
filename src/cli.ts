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
import { insights, recordResult, syncResults } from "./results.js";
import { collectIdeas, readIdeas } from "./ideas.js";
import { listSeries } from "./variants.js";
import { brandKit } from "./brandkit.js";
import { appScreenshots } from "./screenshots.js";
import { renderVideo } from "./video.js";
import { previewDeck } from "./preview.js";
import { setImageLicense } from "./images.js";
import { AppeekyClient } from "./publish.js";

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
  viral <topic> [--kind K] [--since S]  the most liked TikTok slideshows on a topic (Appeeky, 2 API credits)
  plan [--days N]                       next post times for enabled channels
  due                                   slots that need a deck now
  preview <deck> [--gif]                a phone preview page (renders/preview.html), optionally a GIF
  video <deck> [--seconds N] [--fade N] the slides as an MP4 for Reels and Shorts (needs ffmpeg)
  screenshots                           import the app's screenshots for screenshot slides
  brand-kit [url] [--apply]             brand colours, fonts and logo from the app's website
  license <image-ref> <license>         record who may post an image (own, licensed, cc0, by-4.0, unknown…)
  results sync                          bring in views and likes (Spec posts.jsonl or Appeeky)
  results record <deck> --platform tiktok --views N [--likes N --comments N --shares N --saves N]
  insights [--json]                     what worked: hooks, templates, themes, times, hook tests, reposts
  ideas [collect] [--json]              the idea queue; collect fills it from reviews, comments, listing
  series                                series and their parts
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
      gif: { type: "boolean" },
      seconds: { type: "string" },
      fade: { type: "string" },
      apply: { type: "boolean" },
      platform: { type: "string" },
      views: { type: "string" },
      likes: { type: "string" },
      comments: { type: "string" },
      shares: { type: "string" },
      saves: { type: "string" },
      reach: { type: "string" },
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
      case "preview": {
        const r = await previewDeck(openWorkspace(dir), p[0] ?? "", { gif: o.gif });
        out(`open ${r.html}${r.gif ? `\ngif: ${r.gif}` : ""}`);
        return 0;
      }
      case "video": {
        const r = await renderVideo(openWorkspace(dir), p[0] ?? "", { seconds: o.seconds ? Number(o.seconds) : undefined, fade: o.fade ? Number(o.fade) : undefined });
        out(`${r.file} (${r.seconds}s)`);
        return 0;
      }
      case "screenshots": {
        const r = await appScreenshots(openWorkspace(dir));
        out(`from ${r.source}:\n${r.images.map((m) => `${m.ref}  ${m.width}×${m.height}`).join("\n")}\nUse a ref as the image of a slide with kind: screenshot.`);
        return 0;
      }
      case "brand-kit": {
        const r = await brandKit(openWorkspace(dir), { url: p[0], apply: o.apply });
        out(o.json ? r : `${r.source}\ncolours: bg ${r.colors.bg}, text ${r.colors.fg}, accent ${r.colors.accent}\nfound: ${r.colors_found.join(" ")}${r.fonts.length ? `\nfonts: ${r.fonts.join(", ")}` : ""}${r.theme ? `\ntheme: ${r.theme.theme} (${r.theme.why})` : ""}${r.logo ? `\nlogo: ${r.logo}` : ""}\n${r.notes.map((n) => `- ${n}`).join("\n")}\n${r.applied ? "saved" : "not saved: add --apply to save the colours and the logo"}`);
        return 0;
      }
      case "license": {
        if (!p[0] || !p[1]) throw new UserError("license <image-ref> <own|licensed|cc0|pdm|by-4.0|…|unknown>");
        const m = setImageLicense(openWorkspace(dir), p[0], p[1]);
        out(`${m.ref}: ${m.license}`);
        return 0;
      }
      case "results": {
        const ws = openWorkspace(dir);
        if (p[0] === "sync") {
          const client = process.env.APPEEKY_API_KEY ? new AppeekyClient() : undefined;
          const r = await syncResults(ws, client ? (id) => client.analytics(id) : undefined);
          out(o.json ? r : [...r.updated.map((u) => `${u.deck}  ${u.platform ?? ""}  ${Object.entries(u.metrics).map(([k, v]) => `${k} ${v}`).join(", ")}`), ...r.skipped.map((x) => `${x.deck}  skipped: ${x.why}`)].join("\n") || "nothing published yet");
          return 0;
        }
        if (p[0] === "record" && p[1]) {
          const num = (v?: string) => (v === undefined ? undefined : Number(v));
          const d = recordResult(ws, p[1], { platform: o.platform, views: num(o.views), likes: num(o.likes), comments: num(o.comments), shares: num(o.shares), saves: num(o.saves), reach: num(o.reach) });
          out(`saved for ${d.id}`);
          return 0;
        }
        throw new UserError("results sync | results record <deck> --platform tiktok --views N …");
      }
      case "insights": {
        const r = insights(openWorkspace(dir));
        out(o.json ? r : r.markdown);
        return 0;
      }
      case "ideas": {
        const ws = openWorkspace(dir);
        if (p[0] === "collect") {
          const r = await collectIdeas(ws, { offline: o.offline });
          out(o.json ? r : r.added.map((i) => `+ ${i.id}  [${i.source}] ${i.text}`).join("\n") || `nothing new (${r.found} found, all already in the queue)`);
          return 0;
        }
        const ideas = readIdeas(ws);
        out(o.json ? ideas : ideas.map((i) => `${i.id}  ${i.status.padEnd(7)} [${i.source}] ${i.text}`).join("\n") || "no ideas yet: open-slideshow ideas collect");
        return 0;
      }
      case "series": {
        const r = listSeries(openWorkspace(dir));
        out(r.map((s) => `${s.id}\n${s.parts.map((x) => `  part ${x.part}${x.of ? `/${x.of}` : ""}  ${x.deck.padEnd(36)} ${x.status}${x.when ? `  ${x.when}` : ""}`).join("\n")}`).join("\n") || "no series");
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
