# Render and review

`deck_render` writes `01.jpg … NN.jpg` and `sheet.jpg` (all slides side by side), lints the deck, and returns the sheet. Pass `slide: N` to also get slide N full size. Pass `safe_zones: true` to get `sheet-safe.jpg` instead: the same sheet with TikTok's buttons, caption and top tabs drawn over the slides in red.

## Look at the sheet yourself

Before showing the user, check each slide:

1. **The hook reads at a glance**, at thumbnail size.
2. **Words are readable over the photo.** No white text on a bright sky, no words across a face. Fix it with `text_position`, a different photo, or `text_style: "box"` on that slide.
3. **Nothing is cut**, at the edges or at the bottom. The bottom area is kept clear for TikTok's caption and buttons.
4. **The accent lands** on the words that matter, not on "the" or half a phrase.
5. **The photos fit the words** and differ from slide to slide.
6. **The app slide** shows the right icon and name.
7. **Numbers count right**: tips 1, 2, 3; a ranking counts down.

Then show the sheet to the user and ask for changes. Render again after each change. Publishing refuses a deck changed since its last render.

## Lint codes

Errors block publishing (except export). Warnings do not, but read them.

### Structure
| Code | Means | Do |
|---|---|---|
| `no-cover` | First slide is not a cover | Make slide 1 `kind: cover` with the hook |
| `many-covers` | More than one cover | Keep one |
| `short` / `long` | Under 3 / over 12 slides | Aim for 5–8 |
| `template-shape` | Slides drift from `template` | Fix the order, or drop `template` if intended |
| `unknown-template` / `unknown-theme` | Not a known id | Use `templates_list` / `themes_list` |
| `ig-too-many` / `ig-too-few` / `tiktok-too-many` | Platform limits (Instagram 2–20, TikTok 35) | Cut or split the deck |
| `ig-916` | 9:16 for Instagram | Instagram crops carousels to 4:5; use 4:5 |

### Text
| Code | Means | Do |
|---|---|---|
| `text-overflow` | Text taller than the safe area | Shorten, or split the slide |
| `word-cut` | A word is too wide and was broken | Use a shorter word, or a theme with smaller type |
| `wordy` / `long-hook` | Over 45 words / hook over 14 words | Cut |
| `empty-slide`, `cover-empty`, `quote-empty`, `list-empty` | Missing the text that kind needs | Fill it in |
| `markup` | Unbalanced `*stars*` | Close the star, or write `\*` for a literal star |
| `placeholder` | "TODO", "lorem ipsum", "[…]" left in | Write the real text |
| `banned-phrase` | Sounds machine-written | Say it plainly (error if `strict_phrases` is on) |
| `brand-word` / `brand-claim` | Breaks `words_to_avoid` / `claims_never` | Remove it |
| `repeat-hook` | Hook used before | New angle |
| `missing-glyphs`, `font-download`, `font-fallback`, `emoji-shaped` | Languages | See `languages.md` |
| `small-text` | Body or list text had to shrink below ~38 px to fit | Cut words, or split the slide; small text is skipped on a phone |
| `tiktok-ui` | Lines sit under TikTok's buttons (right side), caption (bottom) or top tabs | Move the words (`text_position`), shorten the lines, or check with `safe_zones` |
| `layout` | The slide could not be laid out at all | Read the message; usually an unreadable image file. Re-import the image, or tell the user if it keeps failing |

### Images and colours
| Code | Means | Do |
|---|---|---|
| `image-missing` | `image` ref is not in the workspace | `image_import` it, use the returned ref |
| `photo-contrast` | The photo is bright where the words are | `text_style: "outline"` or `"box"` on that slide, move the words (`text_position`) or the photo (`focus`), or pick a darker photo |
| `busy-photo` | The photo is busy (much detail) where the words are | Same fixes as `photo-contrast`; a calmer part of the photo works best |
| `screenshot-empty` | A `screenshot` slide without its screenshot | `app_screenshots`, then put the ref in `image` (see `screenshots.md`) |
| `small-screenshot` | The phone came out small | Shorten the title above it, or drop the title |
| `license-unknown` | Nobody said the image may be posted | Warning while drafting, error when publishing. If the user owns it or has the rights, `image_license`; otherwise pick another image |
| `no-image` | A photo theme slide without a photo | Add one, or pick a page theme |
| `no-icon` | App slide but no brand icon | Set the App Store id, or `brand_set icon` |
| `contrast` / `accent-contrast` | Colours hard to read | Change `colors` |
| `attribution` | CC BY photos without credit in caption | Add "Photos: … (CC BY)" |

### Caption
| Code | Means | Do |
|---|---|---|
| `no-caption` | Empty caption | Write one or two lines |
| `caption-long` / `ig-caption` | Over 4,000 / 2,200 characters | Shorten |
| `many-hashtags` / `dup-hashtags` / `hashtags-twice` | Too many, repeated, or also in the caption | 3–5 in `hashtags` only |
| `cover-index` | `tiktok.cover_index` past the last slide | Fix the index (0-based) |

## Changing a deck

`deck_update` edits a deck in place:
- `slide_edits: [{ index, set: { title: "…" } }]` changes fields of one slide. Indexes are 0-based. `null` removes a field.
- `insert: [{ index, slide }]`, `remove: [index]` and `move: { from, to }` change the order.
- Any deck field (`theme`, `caption`, `hashtags`, `size`, …).
- `slides` replaces the whole list.

A published deck cannot change. Make a new deck for a new post.
