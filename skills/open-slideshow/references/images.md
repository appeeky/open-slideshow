# Images

Photo themes (`tiktok-classic`, `soft-shadow`, `highlight-box`, `bold-poster`) put a full-screen photo behind every slide. Page themes show a photo card when a slide has an image, and a full-bleed cover when `full_cover` is on. `clean-note` uses none. The `app` slide never needs a photo.

## Finding photos

`image_search { query, orientation: "portrait" }` returns numbered thumbnails. Show them to the user, or pick yourself if they asked you to.

- **Openverse** (default, no key): CC0, public domain and CC BY only, at least 700 px. Quality varies. Many results are museum objects, insects or old scans. Look before you pick.
- **Unsplash or Pexels**: much better phone-style photos, with the user's own `UNSPLASH_ACCESS_KEY` or `PEXELS_API_KEY`. If they search often, suggest getting a free key. Never ask them to paste it in the chat; it goes in their environment.

Search with concrete things a camera sees: "bedside lamp at night", "phone face down on a desk", "messy kitchen morning". Not with ideas: "productivity", "self care".

Pick photos that:
- show the slide's idea, or set its mood;
- look like a real phone photo, not stock-posed people smiling at a laptop;
- have calm space where the text goes (top third for most photo themes);
- are not the same photo twice in one deck, unless that is intended.

Avoid photos that:
- show recognisable people in a way that suggests they endorse the app;
- show logos or brands;
- show children;
- are AI-looking or watermarked.

## Importing

`image_import` takes exactly one of `hit`, `url` or `path`, and returns `{ ref, ... }`. Put `ref` in the slide's `image`.

- `hit`: an item from `image_search`. The license and author come with it.
- `url`: an https image the user gave. Its license is "unknown" unless you pass `license` and `author`. Use it only if the user owns it or has the right to post it, and ask if unsure.
- `path`: a file on this machine, such as the user's photo, a screenshot, or an image another tool generated. Its license is "own".
- Imports are re-encoded to JPEG. EXIF data, including GPS location, is removed. The same image imported twice gets the same ref.
- Refused: SVG, files over 25 MB, images under 600 px on the short side, non-images, http (not https), local or private network addresses.

## Placing

- `focus: { x, y }` (0–100) moves the crop toward that point, e.g. `{ x: 50, y: 30 }` keeps a face near the top in view.
- `text_position` (0–100) moves a photo theme's text up or down. Use it when the text covers the subject.
- `text_style` per slide (`outline`, `shadow`, `box`, `plain`) helps when one photo is too busy for the theme's style.

## Licenses

Every image records who may post it: `own` (the user's), `licensed` (bought, or permission given), `cc0`, `pdm` (public domain), `by-4.0` / `by-3.0` / `by-2.0` (credit needed), `unsplash`, `pexels`, or `unknown`.

- Search hits come with their license. Files (`path`) and the app's own screenshots are `own`. A `url` import is `unknown` unless you pass `license`.
- A deck with an `unknown` image renders, with a `license-unknown` warning, but cannot be published (the warning becomes an error).
- `image_license { ref, license, author }` records the license. Set it only from what the user tells you ("it's my photo", "I bought it on…"). Never mark an image `own` or `licensed` to get past the check.

## Credit

- CC BY photos need the author credited. Export writes `credits.txt`. For posts, add a short credit to the caption ("Photos: A. Name, B. Name (CC BY)"). Lint warns `attribution` until a credit is in the caption.
- CC0 and public domain need nothing, but a credit is still kind.
- Unsplash and Pexels licenses do not require credit; open-slideshow still records the author.

## When search is slow or empty

- "nothing found": use other, more concrete words, or the other orientation.
- "limiting requests (HTTP 429)": the photo host is busy. Wait a minute, pick a different hit, or use another provider.
- "download failed: HTTP 404": the photo was removed. Pick another.
- Offline: use the user's own photos with `path`, or a page theme that does not need photos.
