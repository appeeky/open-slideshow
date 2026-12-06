import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { importImageFromFile, importImageFromUrl, type ImageMeta } from "./images.js";
import { UserError, type Workspace } from "./workspace.js";

/** Phone screenshot folders Spec writes, best first (the largest iPhone, then any phone). */
const SPEC_TYPES = ["APP_IPHONE_69", "APP_IPHONE_67", "APP_IPHONE_65", "APP_IPHONE_61", "APP_IPHONE_58", "APP_IPHONE_55", "phone"];

/** The app's screenshots in a Spec repo: appeeky/screenshots/<store>/<locale>/<device>/*.png|jpg. */
export function specScreenshotFiles(ws: Workspace, locale?: string): string[] {
  const root = ws.spec?.screenshots_dir;
  if (!root || !existsSync(root)) return [];
  const locales = [locale, ...(ws.spec?.locales ?? [])].filter((l): l is string => !!l);
  for (const store of ["app-store", "google-play"]) {
    const sd = join(root, store);
    if (!existsSync(sd)) continue;
    const available = readdirSync(sd).filter((d) => statSync(join(sd, d)).isDirectory());
    for (const loc of [...locales, ...available]) {
      const ld = join(sd, loc);
      if (!existsSync(ld)) continue;
      const types = readdirSync(ld).filter((d) => statSync(join(ld, d)).isDirectory());
      const type = SPEC_TYPES.find((t) => types.includes(t)) ?? types.find((t) => /iphone|phone/i.test(t));
      if (!type) continue;
      const files = readdirSync(join(ld, type))
        .filter((f) => /\.(png|jpe?g)$/i.test(f))
        .sort()
        .map((f) => join(ld, type, f));
      if (files.length) return files;
    }
  }
  return [];
}

export const fullSize = (u: string) => u.replace(/\/\d+x\d+bb\.(jpg|png|webp)$/, "/1290x2796bb.$1");

/** iPhone screenshots from the App Store listing (Apple's public lookup). */
export async function appStoreScreenshotUrls(id: string, country = "us"): Promise<string[]> {
  const res = await fetch(`https://itunes.apple.com/lookup?id=${encodeURIComponent(id)}&country=${encodeURIComponent(country)}&entity=software`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new UserError(`App Store lookup: HTTP ${res.status}`);
  const data = (await res.json()) as { results?: { screenshotUrls?: string[] }[] };
  // The lookup gives small thumbnails; the same path with a larger size returns the original (capped at its real size).
  return (data.results?.[0]?.screenshotUrls ?? []).map(fullSize);
}

/**
 * The app's own screenshots, imported as images to put in a `screenshot` slide. In a Spec repo
 * they come from the repo; otherwise from the App Store listing.
 */
export async function appScreenshots(ws: Workspace, opts: { limit?: number; locale?: string } = {}): Promise<{ source: string; images: ImageMeta[] }> {
  const limit = Math.min(Math.max(opts.limit ?? 6, 1), 10);
  const local = specScreenshotFiles(ws, opts.locale).slice(0, limit);
  if (local.length) {
    const images: ImageMeta[] = [];
    for (const f of local) images.push(await importImageFromFile(ws, f, { source: "spec", license: "own", note: `app screenshot ${f.split("/").slice(-3).join("/")}` }));
    return { source: "appeeky/screenshots", images };
  }
  const id = ws.settings.app.app_store_id;
  if (!id) throw new UserError("no screenshots in this repo and no App Store id; import a screenshot with image_import (path), or set the App Store id with brand_set");
  const urls = (await appStoreScreenshotUrls(id, ws.settings.app.country)).slice(0, limit);
  if (!urls.length) throw new UserError("the App Store listing has no iPhone screenshots; import one with image_import");
  const images: ImageMeta[] = [];
  for (const u of urls) images.push(await importImageFromUrl(ws, u, { source: "app-store", license: "own", note: "app screenshot" }));
  return { source: "App Store", images };
}
