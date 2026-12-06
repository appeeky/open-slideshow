import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { isIP } from "node:net";
import { join } from "node:path";
import sharp from "sharp";
import { imagesDir, isInside, readJson, UserError, writeAtomic, type Workspace } from "./workspace.js";

export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const MAX_PIXELS = 80_000_000;
const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp", "avif", "heif", "gif", "tiff"]);

export interface ImageMeta {
  ref: string;
  width: number;
  height: number;
  source: string;
  license: string;
  author?: string;
  url?: string;
  landing_url?: string;
  attribution?: string;
  note?: string;
  imported_at: string;
}

// ---------- network safety ----------
function privateV4(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number) as [number, number];
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224 || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
}

export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) return privateV4(ip);
  const v6 = ip.toLowerCase();
  if (v6 === "::" || v6 === "::1") return true;
  const mapped = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return privateV4(mapped[1]!);
  return v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe8") || v6.startsWith("fe9") || v6.startsWith("fea") || v6.startsWith("feb") || v6.startsWith("ff");
}

/** Refuses URLs that point at this machine or a private network, before every hop. */
export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UserError(`not a URL: ${raw}`);
  }
  if (url.protocol !== "https:") throw new UserError("only https image URLs are allowed");
  if (url.username || url.password) throw new UserError("URLs with credentials are not allowed");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) throw new UserError("local addresses are not allowed");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => {
    throw new UserError(`cannot resolve ${host}`);
  });
  if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) throw new UserError(`${host} points to a private address`);
  return url;
}

export async function download(raw: string, retried = false): Promise<Buffer> {
  let current = raw;
  for (let hop = 0; hop < 4; hop++) {
    const url = await assertPublicUrl(current);
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(20_000), headers: { "user-agent": "open-slideshow" } });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) throw new UserError("redirect without a location");
      current = new URL(loc, url).toString();
      continue;
    }
    if (res.status === 429 || res.status === 503) {
      const wait = Math.min(Number(res.headers.get("retry-after") ?? 2) || 2, 5);
      if (!retried) {
        await new Promise((r) => setTimeout(r, wait * 1000));
        return download(raw, true);
      }
      throw new UserError(`${url.hostname} is limiting requests right now (HTTP ${res.status}); wait a minute or pick another image`);
    }
    if (!res.ok) throw new UserError(`download failed: HTTP ${res.status}`);
    const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim();
    if (type && !type.startsWith("image/") && type !== "application/octet-stream") throw new UserError(`not an image (${type})`);
    if (type === "image/svg+xml") throw new UserError("SVG images are not accepted");
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > MAX_IMAGE_BYTES) throw new UserError("image is larger than 25 MB");
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      total += chunk.byteLength;
      if (total > MAX_IMAGE_BYTES) throw new UserError("image is larger than 25 MB");
      chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }
  throw new UserError("too many redirects");
}

// ---------- storing ----------
/** Decodes, turns upright, strips metadata (GPS too) and stores the image as JPEG under images/. */
export async function storeImage(ws: Workspace, input: Buffer, meta: Omit<ImageMeta, "ref" | "width" | "height" | "imported_at">, opts: { minSize?: number } = {}): Promise<ImageMeta> {
  let info: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try {
    info = await sharp(input, { limitInputPixels: MAX_PIXELS }).metadata();
  } catch {
    throw new UserError("the file is not an image that can be read");
  }
  if (!info.format || !ALLOWED_FORMATS.has(info.format)) throw new UserError(`image format ${info.format ?? "unknown"} is not accepted (use JPEG, PNG, WebP, AVIF or HEIC)`);
  const min = opts.minSize ?? 200;
  if ((info.width ?? 0) < min || (info.height ?? 0) < min) throw new UserError(`image is too small (${info.width}×${info.height}); use at least 200 px, and 600 px or more for a photo behind the words`);
  const out = await sharp(input, { limitInputPixels: MAX_PIXELS, animated: false })
    .rotate()
    .resize({ width: 2160, height: 2700, fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
  const sha = createHash("sha256").update(out.data).digest("hex").slice(0, 16);
  const ref = `${sha}.jpg`;
  const dir = imagesDir(ws);
  const file = join(dir, ref);
  const full: ImageMeta = { ref, width: out.info.width, height: out.info.height, ...meta, imported_at: new Date().toISOString() };
  if (!existsSync(file)) writeAtomic(file, out.data);
  const metaFile = join(dir, `${sha}.json`);
  if (!existsSync(metaFile)) writeAtomic(metaFile, JSON.stringify(full, null, 2));
  return readJson<ImageMeta>(metaFile, full);
}

export async function importImageFromUrl(ws: Workspace, url: string, meta: Partial<Omit<ImageMeta, "ref" | "width" | "height" | "imported_at">> = {}, opts: { minSize?: number } = {}): Promise<ImageMeta> {
  const buf = await download(url);
  return storeImage(ws, buf, { source: meta.source ?? "url", license: meta.license ?? "unknown", url, ...meta }, opts);
}

/** A file the user has. Paths outside the workspace are fine to read (it is the user's machine), never to reference. */
export async function importImageFromFile(ws: Workspace, path: string, meta: Partial<Omit<ImageMeta, "ref" | "width" | "height" | "imported_at">> = {}): Promise<ImageMeta> {
  if (!existsSync(path)) throw new UserError(`no file at ${path}`);
  const st = statSync(path);
  if (!st.isFile()) throw new UserError(`${path} is not a file`);
  if (st.size > MAX_IMAGE_BYTES) throw new UserError("image is larger than 25 MB");
  if (/\.svgz?$/i.test(path)) throw new UserError("SVG images are not accepted");
  return storeImage(ws, readFileSync(path), { source: meta.source ?? "local", license: meta.license ?? "own", ...meta });
}

export function listImages(ws: Workspace): ImageMeta[] {
  const dir = imagesDir(ws);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /^[0-9a-f]{16}\.json$/.test(f))
    .map((f) => readJson<ImageMeta | null>(join(dir, f), null))
    .filter((m): m is ImageMeta => !!m && existsSync(join(dir, m.ref)) && isInside(dir, join(dir, m.ref)));
}

export function imageMeta(ws: Workspace, ref: string): ImageMeta | null {
  const m = ref.match(/([0-9a-f]{16})\.jpg$/);
  if (!m) return null;
  return readJson<ImageMeta | null>(join(imagesDir(ws), `${m[1]}.json`), null);
}

/** Licenses people can record with image_license: their own, bought or licensed, or an open license. */
export const LICENSES = ["own", "licensed", "cc0", "pdm", "by-4.0", "by-3.0", "by-2.0", "unsplash", "pexels", "unknown"] as const;

/** Whether someone said the image may be posted: anything but unknown. */
export function licenseKnown(m: ImageMeta): boolean {
  return !!m.license && m.license !== "unknown";
}

/** Records who may post an image and under which license; the image itself does not change. */
export function setImageLicense(ws: Workspace, ref: string, license: string, extra: { author?: string; note?: string } = {}): ImageMeta {
  const m = imageMeta(ws, ref);
  if (!m) throw new UserError(`no image ${ref}; image_list shows them`);
  if (!(LICENSES as readonly string[]).includes(license)) throw new UserError(`license: one of ${LICENSES.join(", ")}`);
  const next: ImageMeta = { ...m, license, ...(extra.author ? { author: extra.author } : {}), ...(extra.note ? { note: extra.note } : {}) };
  writeAtomic(join(imagesDir(ws), `${m.ref.replace(/\.jpg$/, "")}.json`), JSON.stringify(next, null, 2));
  return next;
}

/** Licenses that need the author named somewhere: we put it in credits.txt and the caption suggestion. */
export function needsAttribution(m: ImageMeta | null): boolean {
  return !!m && /^(by|cc-by|cc by)/i.test(m.license);
}

// ---------- search ----------
export interface ImageHit {
  provider: "openverse" | "unsplash" | "pexels";
  id: string;
  url: string;
  thumb: string;
  width?: number;
  height?: number;
  author?: string;
  license: string;
  landing_url?: string;
  attribution?: string;
  download_location?: string;
}

const OPENVERSE_PAGE = 20;

export async function searchImages(query: string, opts: { provider?: ImageHit["provider"]; orientation?: "portrait" | "landscape" | "square"; limit?: number } = {}): Promise<ImageHit[]> {
  const limit = Math.min(Math.max(opts.limit ?? 12, 1), 30);
  const provider = opts.provider ?? (process.env.UNSPLASH_ACCESS_KEY ? "unsplash" : process.env.PEXELS_API_KEY ? "pexels" : "openverse");
  const q = encodeURIComponent(query.slice(0, 200));
  if (provider === "unsplash") {
    const key = process.env.UNSPLASH_ACCESS_KEY;
    if (!key) throw new UserError("set UNSPLASH_ACCESS_KEY (your own key from unsplash.com/developers) to search Unsplash");
    const res = await fetch(`https://api.unsplash.com/search/photos?query=${q}&per_page=${limit}${opts.orientation ? `&orientation=${opts.orientation === "square" ? "squarish" : opts.orientation}` : ""}`, { headers: { authorization: `Client-ID ${key}`, "accept-version": "v1" }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new UserError(`Unsplash: HTTP ${res.status}`);
    const data = (await res.json()) as { results: { id: string; width: number; height: number; urls: { regular: string; small: string; full: string }; user: { name: string }; links: { html: string; download_location: string } }[] };
    return data.results.map((r) => ({ provider, id: r.id, url: r.urls.full, thumb: r.urls.small, width: r.width, height: r.height, author: r.user.name, license: "unsplash", landing_url: r.links.html, attribution: `Photo by ${r.user.name} on Unsplash`, download_location: r.links.download_location }));
  }
  if (provider === "pexels") {
    const key = process.env.PEXELS_API_KEY;
    if (!key) throw new UserError("set PEXELS_API_KEY (your own key from pexels.com/api) to search Pexels");
    const res = await fetch(`https://api.pexels.com/v1/search?query=${q}&per_page=${limit}${opts.orientation ? `&orientation=${opts.orientation}` : ""}`, { headers: { authorization: key }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new UserError(`Pexels: HTTP ${res.status}`);
    const data = (await res.json()) as { photos: { id: number; width: number; height: number; url: string; photographer: string; src: { original: string; medium: string } }[] };
    return data.photos.map((p) => ({ provider, id: String(p.id), url: p.src.original, thumb: p.src.medium, width: p.width, height: p.height, author: p.photographer, license: "pexels", landing_url: p.url, attribution: `Photo by ${p.photographer} on Pexels` }));
  }
  // Openverse needs no key; anonymous requests get at most 20 results a page (more is a 401). Only licenses that allow changes and commercial use: no ND, no NC, no SA.
  const res = await fetch(`https://api.openverse.org/v1/images/?q=${q}&license=cc0,pdm,by&size=large&page_size=${Math.min(limit * 2, OPENVERSE_PAGE)}&mature=false${opts.orientation ? `&aspect_ratio=${opts.orientation === "portrait" ? "tall" : opts.orientation === "landscape" ? "wide" : "square"}` : ""}`, { headers: { "user-agent": "open-slideshow" }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new UserError(`Openverse: HTTP ${res.status}`);
  const data = (await res.json()) as { results: { id: string; url: string; thumbnail: string; width?: number; height?: number; creator?: string; license: string; license_version?: string; foreign_landing_url?: string; attribution?: string }[] };
  return data.results
    .filter((r) => ["cc0", "pdm", "by"].includes(r.license) && (!r.width || !r.height || Math.min(r.width, r.height) >= 700))
    .slice(0, limit)
    .map((r) => ({ provider: "openverse" as const, id: r.id, url: r.url, thumb: r.thumbnail, width: r.width, height: r.height, author: r.creator, license: r.license === "by" ? `by-${r.license_version ?? "4.0"}` : r.license, landing_url: r.foreign_landing_url, attribution: r.attribution }));
}

export async function importHit(ws: Workspace, hit: ImageHit): Promise<ImageMeta> {
  if (hit.provider === "unsplash" && hit.download_location && process.env.UNSPLASH_ACCESS_KEY) {
    // Unsplash's rules: count a download when a photo is used.
    await fetch(hit.download_location, { headers: { authorization: `Client-ID ${process.env.UNSPLASH_ACCESS_KEY}` }, signal: AbortSignal.timeout(10_000) }).catch(() => undefined);
  }
  return importImageFromUrl(ws, hit.url, { source: hit.provider, license: hit.license, author: hit.author, landing_url: hit.landing_url, attribution: hit.attribution });
}

/** Thumbnails of the hits in one numbered picture, so the agent can look before it picks. */
export async function hitsSheet(hits: ImageHit[]): Promise<Buffer | null> {
  const thumbs = await Promise.all(
    hits.map(async (h) => {
      try {
        // Openverse's own thumbnails fail now and then (HTTP 424): fall back to the image itself.
        const buf = await download(h.thumb).catch(() => download(h.url));
        return await sharp(buf, { limitInputPixels: MAX_PIXELS }).rotate().resize(300, 375).jpeg().toBuffer();
      } catch {
        return null;
      }
    }),
  );
  const ok: { t: Buffer; i: number }[] = [];
  thumbs.forEach((t, i) => {
    if (t) ok.push({ t, i });
  });
  if (!ok.length) return null;
  const { contactSheet } = await import("./render.js");
  return contactSheet(ok.map((x) => x.t), "4:5", Math.min(ok.length, 6), ok.map((x) => `${x.i + 1}. ${hits[x.i]!.license}`));
}
