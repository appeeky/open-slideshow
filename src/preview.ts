import { readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { freshRenders } from "./decks.js";
import { captionText } from "./lint.js";
import { tiktokZones } from "./readability.js";
import { SIZES } from "./schema.js";
import { loadDeck, rendersDir, writeAtomic, type Workspace } from "./workspace.js";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** A page that shows the deck the way it looks on a phone: swipe (or arrow keys), caption below, TikTok's buttons on a toggle. */
export function previewHtml(deck: { id: string; size: keyof typeof SIZES }, files: string[], caption: string, handle?: string): string {
  const { width: W, height: H } = SIZES[deck.size];
  const zones = tiktokZones(deck.size)
    .map((z) => `<div class="zone" style="left:${((z.x0 / W) * 100).toFixed(2)}%;top:${((z.y0 / H) * 100).toFixed(2)}%;width:${(((z.x1 - z.x0) / W) * 100).toFixed(2)}%;height:${(((z.y1 - z.y0) / H) * 100).toFixed(2)}%" title="${esc(z.label)}"></div>`)
    .join("");
  const slides = files.map((f, i) => `<figure class="slide"><img src="${esc(f)}" alt="Slide ${i + 1}" loading="${i < 2 ? "eager" : "lazy"}"><div class="zones">${zones}</div></figure>`).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(deck.id)}: preview</title>
<style>
  :root { color-scheme: dark; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #1b1b1d; color: #f2f2f2; }
  .phone { width: min(390px, 92vw); aspect-ratio: 9 / 19.5; background: #000; border-radius: 48px; padding: 14px; box-sizing: border-box; box-shadow: 0 30px 80px rgba(0,0,0,.5); display: flex; flex-direction: column; }
  .screen { position: relative; flex: 1; border-radius: 36px; overflow: hidden; background: #000; display: flex; flex-direction: column; justify-content: center; }
  .track { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; }
  .track::-webkit-scrollbar { display: none; }
  .slide { position: relative; flex: 0 0 100%; margin: 0; scroll-snap-align: center; aspect-ratio: ${W} / ${H}; }
  .slide img { width: 100%; height: 100%; display: block; }
  .zones { position: absolute; inset: 0; display: none; pointer-events: none; }
  .show-zones .zones { display: block; }
  .zone { position: absolute; background: rgba(255,45,85,.28); outline: 2px solid #ff2d55; }
  .dots { position: absolute; bottom: 12px; left: 0; right: 0; display: flex; justify-content: center; gap: 5px; }
  .dot { width: 6px; height: 6px; border-radius: 3px; background: rgba(255,255,255,.4); }
  .dot.on { background: #fff; }
  .meta { width: min(390px, 92vw); margin-top: 16px; font-size: 14px; line-height: 1.45; white-space: pre-wrap; }
  .meta b { display: block; margin-bottom: 4px; }
  .bar { display: flex; gap: 8px; margin-top: 12px; }
  button { font: inherit; font-size: 13px; padding: 8px 12px; border-radius: 8px; border: 1px solid #444; background: #2a2a2d; color: inherit; cursor: pointer; }
  button:focus-visible { outline: 2px solid #8ab4ff; outline-offset: 2px; }
</style>
</head>
<body>
<main>
  <div class="phone"><div class="screen" id="screen">
    <div class="track" id="track" tabindex="0" aria-label="Slides, swipe or use the arrow keys">${slides}</div>
    <div class="dots" id="dots">${files.map((_, i) => `<span class="dot${i === 0 ? " on" : ""}"></span>`).join("")}</div>
  </div></div>
  <div class="meta"><b>${esc(handle ?? deck.id)}</b>${esc(caption)}</div>
  <div class="bar">
    <button type="button" id="prev">Previous</button>
    <button type="button" id="next">Next</button>
    <button type="button" id="zones" aria-pressed="false">Show TikTok's buttons</button>
  </div>
</main>
<script>
  const track = document.getElementById("track");
  const dots = [...document.querySelectorAll(".dot")];
  const go = (d) => track.scrollBy({ left: d * track.clientWidth, behavior: "smooth" });
  document.getElementById("prev").onclick = () => go(-1);
  document.getElementById("next").onclick = () => go(1);
  track.addEventListener("keydown", (e) => { if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); });
  track.addEventListener("scroll", () => { const i = Math.round(track.scrollLeft / track.clientWidth); dots.forEach((d, j) => d.classList.toggle("on", i === j)); });
  const z = document.getElementById("zones");
  z.onclick = () => { const on = document.getElementById("screen").classList.toggle("show-zones"); z.setAttribute("aria-pressed", String(on)); z.textContent = on ? "Hide TikTok's buttons" : "Show TikTok's buttons"; };
</script>
</body>
</html>
`;
}

/**
 * A preview to review before posting: preview.html (open it in a browser) and, with gif, a small
 * looping preview.gif for a pull request or a chat.
 */
export async function previewDeck(ws: Workspace, id: string, opts: { gif?: boolean; seconds?: number } = {}): Promise<{ html: string; gif?: string }> {
  const deck = loadDeck(ws, id);
  const manifest = freshRenders(ws, deck);
  const dir = rendersDir(ws, id);
  const html = join(dir, "preview.html");
  writeAtomic(html, previewHtml(deck, manifest.files, captionText(deck), ws.settings.brand.handle ? `@${ws.settings.brand.handle.replace(/^@/, "")}` : ws.settings.brand.name || ws.settings.app.name));
  if (!opts.gif) return { html };
  const { width: W, height: H } = SIZES[deck.size];
  const w = 360;
  const h = Math.round((H / W) * w);
  const frames = await Promise.all(manifest.files.map((f) => sharp(readFileSync(join(dir, f))).resize(w, h).png().toBuffer()));
  const delay = Math.round((opts.seconds ?? 1.6) * 1000);
  const gif = await sharp(frames, { join: { animated: true } })
    .gif({ delay: frames.map(() => delay), loop: 0, effort: 7 })
    .toBuffer();
  const file = join(dir, "preview.gif");
  writeAtomic(file, gif);
  return { html, gif: file };
}
