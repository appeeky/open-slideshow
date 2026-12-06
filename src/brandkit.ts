import { existsSync, readFileSync } from "node:fs";
import { fetchAppStore } from "./brand.js";
import { assertPublicUrl, importImageFromUrl } from "./images.js";
import { contrast, hexToRgb, luminance, readableOn, rgbToHex, THEMES } from "./themes.js";
import type { Colors } from "./schema.js";
import { saveSettings, UserError, type Workspace } from "./workspace.js";

const MAX_PAGE = 2 * 1024 * 1024;

/** A web page or stylesheet as text, over https only, never from a private address. */
export async function fetchText(raw: string, max = MAX_PAGE): Promise<{ url: string; text: string }> {
  let current = raw;
  for (let hop = 0; hop < 4; hop++) {
    const url = await assertPublicUrl(current);
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(15_000), headers: { "user-agent": "open-slideshow", accept: "text/html,text/css,*/*;q=0.5" } });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) throw new UserError("redirect without a location");
      current = new URL(loc, url).toString();
      continue;
    }
    if (res.status === 401 || res.status === 403 || res.status === 429) throw new UserError(`${url.hostname} refused to be read (HTTP ${res.status}); try again later, or give the brand colours with brand_set colors`);
    if (!res.ok) throw new UserError(`${url.hostname}: HTTP ${res.status}`);
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      total += chunk.byteLength;
      if (total > max) break;
      chunks.push(Buffer.from(chunk));
    }
    return { url: url.toString(), text: Buffer.concat(chunks).toString("utf8") };
  }
  throw new UserError("too many redirects");
}

const HEX = /#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;
const RGB = /rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/g;

function normHex(h: string): string {
  const x = h.replace("#", "").toLowerCase();
  return `#${x.length === 3 ? [...x].map((c) => c + c).join("") : x}`;
}

const saturation = (hex: string) => {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
};

/** Colours in some CSS or HTML, most used first, with the brand's own variables counted extra. */
export function colorsIn(text: string): { hex: string; count: number }[] {
  const counts = new Map<string, number>();
  const add = (hex: string, n = 1) => counts.set(hex, (counts.get(hex) ?? 0) + n);
  for (const m of text.matchAll(HEX)) add(normHex(m[0]));
  for (const m of text.matchAll(RGB)) add(rgbToHex([Number(m[1]), Number(m[2]), Number(m[3])].map((v) => Math.min(255, v)) as [number, number, number]));
  // --brand, --primary, --accent… and <meta name="theme-color"> say what the brand colour is.
  for (const m of text.matchAll(/--(?:brand|primary|accent|main|theme)[\w-]*\s*:\s*(#[0-9a-fA-F]{3,6})\b/g)) add(normHex(m[1]!), 25);
  for (const m of text.matchAll(/<meta[^>]+name=["']theme-color["'][^>]*content=["'](#[0-9a-fA-F]{3,6})["']/gi)) add(normHex(m[1]!), 40);
  for (const m of text.matchAll(/<meta[^>]+content=["'](#[0-9a-fA-F]{3,6})["'][^>]*name=["']theme-color["']/gi)) add(normHex(m[1]!), 40);
  return [...counts.entries()].map(([hex, count]) => ({ hex, count })).sort((a, b) => b.count - a.count);
}

/** Font families named in the CSS and Google Fonts links. */
export function fontsIn(text: string): string[] {
  const out = new Map<string, number>();
  const add = (f: string) => {
    const name = f.trim().replace(/^["']|["']$/g, "");
    if (!name || /[:;{}()]/.test(name) || name.length > 40 || /^(inherit|initial|sans-serif|serif|monospace|system-ui|-apple-system|blinkmacsystemfont|var\(.*|ui-[\w-]+|arial|helvetica( neue)?|segoe ui|roboto|apple color emoji|segoe ui emoji)$/i.test(name)) return;
    out.set(name, (out.get(name) ?? 0) + 1);
  };
  for (const m of text.matchAll(/font-family\s*:\s*([^;}"']+(?:["'][^"']+["'][^;}]*)?)/gi)) add(m[1]!.split(",")[0]!);
  for (const m of text.matchAll(/fonts\.googleapis\.com\/css2?\?family=([^"'&>]+)/gi)) for (const f of decodeURIComponent(m[1]!).split("&family=")) add(f.split(":")[0]!.replace(/\+/g, " "));
  return [...out.entries()].sort((a, b) => b[1] - a[1]).map(([f]) => f).slice(0, 5);
}

/** The best logo on the page: an Apple touch icon, then the largest icon. Never the share image: it is a banner, not a logo. */
export function logoIn(html: string, base: string): string | undefined {
  const links = [...html.matchAll(/<link[^>]+>/gi)].map((m) => m[0]);
  const href = (tag: string) => tag.match(/href=["']([^"']+)["']/i)?.[1];
  const touch = links.find((l) => /rel=["'][^"']*apple-touch-icon/i.test(l));
  const icon = links.filter((l) => /rel=["'][^"']*icon/i.test(l)).sort((a, b) => Number(b.match(/sizes=["'](\d+)/)?.[1] ?? 0) - Number(a.match(/sizes=["'](\d+)/)?.[1] ?? 0))[0];
  for (const c of [touch && href(touch), icon && href(icon)]) {
    if (!c || /\.(svgz?|ico)(\?|$)/i.test(c)) continue;
    try {
      return new URL(c, base).toString();
    } catch {
      /* not a URL */
    }
  }
  return undefined;
}

/** Picks a background, text and accent from the brand's colours, keeping text readable. */
export function proposeColors(found: string[], opts: { dark?: boolean } = {}): { colors: Colors; why: string[] } {
  const why: string[] = [];
  const neutral = (h: string) => saturation(h) < 0.12;
  const vivid = found.filter((h) => saturation(h) > 0.35 && luminance(h) > 0.03 && luminance(h) < 0.85);
  const accent = vivid[0] ?? found.find((h) => luminance(h) > 0.03 && luminance(h) < 0.9) ?? "#ff4d6d";
  // Backgrounds and text are the site's near-greys; a pastel is an accent, not a page.
  const darks = found.filter((h) => luminance(h) < 0.03 && neutral(h));
  const lights = found.filter((h) => luminance(h) > 0.85 && neutral(h));
  // A light page unless the site says it is dark (its theme-color) or has no light greys at all.
  const darkSite = !!darks.length && (opts.dark || !lights.length);
  const bg = darkSite ? darks[0]! : lights.find((h) => h !== "#ffffff") ?? "#ffffff";
  let fg = darkSite ? lights[0] ?? "#ffffff" : darks[0] ?? "#111111";
  if (contrast(fg, bg) < 4.5) {
    fg = readableOn(bg);
    why.push("text colour changed to stay readable on the background");
  }
  if (contrast(accent, bg) < 3) why.push(`the accent ${accent} is faint on ${bg}: use a theme where *words* sit on an accent box (highlight-box), or pick another accent`);
  why.unshift(`accent ${accent} is the brand's most used strong colour`);
  return { colors: { bg, fg, accent }, why };
}

/** The theme whose fonts are closest to the brand's. */
export function themeForFonts(fonts: string[]): { theme: string; why: string } | undefined {
  const f = fonts.join(" ").toLowerCase();
  if (!f) return undefined;
  if (/serif|playfair|lora|merriweather|garamond|libre baskerville|dm serif|fraunces|instrument serif|crimson/.test(f) && !/sans/.test(f)) return { theme: "editorial-ink", why: "the brand uses a serif" };
  if (/anton|bebas|oswald|league gothic|archivo black|condensed|impact/.test(f)) return { theme: "bold-poster", why: "the brand uses a tall, condensed display font" };
  if (/inter|sf pro|geist|manrope|dm sans|plus jakarta|poppins|nunito|work sans|outfit/.test(f)) return { theme: "clean-note", why: "the brand uses a clean sans-serif" };
  return undefined;
}

export interface BrandKit {
  source: string;
  colors_found: string[];
  colors: Colors;
  fonts: string[];
  theme?: { theme: string; why: string };
  logo?: string;
  notes: string[];
  applied: boolean;
  icon?: string;
}

/**
 * Brand colours, fonts and logo from the app's website (or the playbook in a Spec repo). It only
 * proposes; with apply it saves the colours as the brand colours and imports the logo as the icon.
 */
export async function brandKit(ws: Workspace, opts: { url?: string; apply?: boolean } = {}): Promise<BrandKit> {
  const notes: string[] = [];
  let text = "";
  let source = "";
  let logo: string | undefined;
  let url = opts.url;
  if (!url && ws.settings.app.app_store_id) {
    const store = await fetchAppStore(ws, ws.settings.app.app_store_id, ws.settings.app.country);
    if (store?.seller) notes.push(`App Store seller: ${store.seller}`);
    const lookup = await fetch(`https://itunes.apple.com/lookup?id=${encodeURIComponent(ws.settings.app.app_store_id)}`, { signal: AbortSignal.timeout(10_000) })
      .then((r) => r.json() as Promise<{ results?: { sellerUrl?: string }[] }>)
      .catch(() => ({ results: [] as { sellerUrl?: string }[] }));
    url = lookup.results?.[0]?.sellerUrl;
  }
  if (url) {
    const page = await fetchText(url);
    source = page.url;
    text = page.text;
    logo = logoIn(page.text, page.url);
    // Same-site stylesheets hold most of the colours.
    const sheets = [...page.text.matchAll(/<link[^>]+rel=["']stylesheet["'][^>]*>/gi)].map((m) => m[0].match(/href=["']([^"']+)["']/i)?.[1]).filter((h): h is string => !!h);
    for (const href of sheets.slice(0, 4)) {
      try {
        const u = new URL(href, page.url);
        if (u.hostname !== new URL(page.url).hostname) continue;
        text += `\n${(await fetchText(u.toString(), 600_000)).text}`;
      } catch {
        /* a stylesheet that does not load is fine */
      }
    }
  }
  if (ws.spec?.playbook && existsSync(ws.spec.playbook)) {
    const pb = readFileSync(ws.spec.playbook, "utf8");
    if (/#[0-9a-fA-F]{3,6}\b/.test(pb)) {
      text = `${pb.split("\n").filter((l) => /colou?r|brand|#[0-9a-f]{3,6}/i.test(l)).join("\n")}\n${text}`;
      source = source ? `${source} + appeeky/playbook.md` : "appeeky/playbook.md";
    }
  }
  if (!text) throw new UserError(ws.settings.app.app_store_id ? "the App Store listing names no website for this app; give the website (url)" : "give the app's website (url), or set the App Store id so its seller website can be read");
  const found = colorsIn(text).map((c) => c.hex);
  if (!found.length) throw new UserError(`no colours found on ${source}; give the brand colours with brand_set colors`);
  const themeColor = text.match(/<meta[^>]+name=["']theme-color["'][^>]*content=["'](#[0-9a-fA-F]{3,6})["']/i)?.[1];
  const { colors, why } = proposeColors(found, { dark: !!themeColor && luminance(normHex(themeColor)) < 0.03 });
  notes.push(...why);
  const fonts = fontsIn(text);
  const theme = themeForFonts(fonts);
  if (fonts.length && !theme) notes.push(`the brand's fonts (${fonts.join(", ")}) are not built in; the themes use TikTok Sans, Inter, Anton and Instrument Serif`);
  let icon: string | undefined;
  if (opts.apply) {
    const s = structuredClone(ws.settings);
    s.brand.colors = colors;
    if (logo && !s.brand.icon) {
      try {
        // Icons are small (a touch icon is 180 px); the app slide draws them small too.
        icon = (await importImageFromUrl(ws, logo, { source: "website", license: "own", note: "brand logo" }, { minSize: 120 })).ref;
        s.brand.icon = icon;
      } catch (e) {
        notes.push(`the logo could not be imported (${(e as Error).message}); import it with image_import`);
      }
    }
    if (!logo && !s.brand.icon) notes.push("no logo found on the site (only a favicon); import the app icon with image_import, or set the App Store id");
    if (theme && THEMES.some((t) => t.id === theme.theme)) notes.push(`try the ${theme.theme} theme (${theme.why})`);
    saveSettings(ws, s);
  }
  return { source, colors_found: found.slice(0, 12), colors, fonts, ...(theme ? { theme } : {}), ...(logo ? { logo } : {}), notes, applied: !!opts.apply, ...(icon ? { icon } : {}) };
}
