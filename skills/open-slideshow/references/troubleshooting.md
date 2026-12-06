# Troubleshooting: message → what to do

Every tool error says what went wrong. Most also say the fix. This list covers the rest, and what to tell the user.

## Workspace

| Message | Do |
|---|---|
| `…: not valid YAML (…)` | A file was edited by hand and broke. Show the user the file and line. Fix it only if they agree. |
| `id is "x" but the folder is "y"` | A deck folder was renamed. Rename it back, or change `id` to match. |
| `no deck "x"` | `deck_list` shows the real ids. |
| `deck "x" already exists` | Use `deck_update`, or create with another id. |
| `appeeky.spec.yaml` broken | Spec mode refuses to guess. Tell the user Spec's file has an error and where. Do not fall back to standalone mode, and do not edit Spec's file. |
| Warning "run social pull" | Spec mode without `accounts.yaml`. The user runs Spec's `social pull` to get connected accounts. |

`workspace_info` shows the mode (standalone or Spec), the folder, decks and channels. Check it first when files are not where you expect.

## Deck and render

| Message | Do |
|---|---|
| `unknown theme` | `themes_list`. |
| `no slide N (deck has M, counted from 0)` | Indexes start at 0. |
| `deck x is already published` | Make a new deck. |
| `not rendered yet` / `changed since it was rendered` / `render … is missing` | Call `deck_render`, look at the sheet again, then publish. |
| `fix these first: …` | Lint errors block publishing. Fix them (`review.md`). |
| `making a video needs ffmpeg` | The user installs ffmpeg (the message says how), or sets `FFMPEG_PATH`. Ask before installing anything. |
| `ffmpeg failed: …` | Read the last lines. Usually a slide file is missing: render again. |
| `wait N days before posting it again` / `was used before` | Reposts need 30 days and a hook people have not seen. |
| `the translation has N slides` / `is a … in the original but …` | `deck_translate` needs every slide, in order, with the same kinds and list lengths. |
| `each hook must be different` | Each `hook_test` hook must differ from the cover and from each other. |
| `the series has N parts` | All parts exist. Start a new series, or ask the user. |
| `no idea x` | `ideas_list` shows the ids. |
| `no colours found` / `give the app's website` / `names no website` | Pass `url`, or set colours with `brand_set`. |
| `… refused to be read (HTTP 403)` | The site blocks automated reads. Try later, or ask the user for the brand colours. |
| `no screenshots in this repo and no App Store id` | `image_import` a screenshot the user sends, or set the App Store id. |

## Images

| Message | Do |
|---|---|
| `only https image URLs` / `local addresses are not allowed` / `points to a private address` | open-slideshow only downloads from the public internet. Ask for a public https link, or save the file and use `path`. |
| `limiting requests (HTTP 429)` | Wait a minute, or pick another photo or provider. |
| `download failed: HTTP 404/403` | The photo is gone or blocked. Pick another one. |
| `SVG images are not accepted` / `format … not accepted` | Convert to PNG or JPEG first. |
| `image is too small` | Under 200 px. Use a bigger image; 600 px or more for a photo behind the words. Screenshots from a phone are fine. |
| `larger than 25 MB` | Resize or export a smaller JPEG. |
| `set UNSPLASH_ACCESS_KEY` / `set PEXELS_API_KEY` | Use Openverse, or the user adds their key to their environment and restarts the agent. |
| `give exactly one of hit, url or path` | Pass only one. |

## Fonts and languages

| Message | Do |
|---|---|
| `font-download` | Offline, or `OPEN_SLIDESHOW_OFFLINE=1` is set. Connect and render again. |
| `missing-glyphs` | That script is not supported yet (`languages.md`). |

## Publishing

| Message | Do |
|---|---|
| `set APPEEKY_API_KEY` | The user adds their Appeeky key to their environment and restarts the agent. Without it, use `export` or `photos`. Never ask them to paste the key in chat. |
| `Appeeky refused the key` | Wrong or revoked key. The user makes a new one in Appeeky. |
| `check your plan or balance` | Posting needs a plan or balance in Appeeky. Tell the user. Do not retry in a loop. |
| `no accounts` | Set `accounts` on the deck, or pass them in the call. |
| `you have N tiktok accounts (…)` | Ask which one, then use `tiktok:@handle`, or `tiktok:all` if they want all. |
| `no connected account matches` | The message lists connected accounts. The user connects the missing one in Appeeky. |
| `… reconnect it in Appeeky` | The account's login expired. The user reconnects it in Appeeky. |
| `TikTok and Instagram only` | Other networks get `export`. |
| `is in the past` / `not a date and time` / time zone | Ask for a time. Send ISO with zone, at least a minute ahead. |
| `already sent (post …)` / `already drafted` | Already done. Only pass `again: true` if the user wants a second post of the same deck. |
| `adding to Photos works on macOS only` | Use `export`. |
| Photos asks for permission / osascript error | The user allows control of Photos in System Settings → Privacy & Security → Automation. |
| `set POSTIZ_API_KEY` | The user adds their Postiz key (Postiz: Settings, Public API) to their environment and restarts the agent; for a self-hosted Postiz also `POSTIZ_API_URL`. Never ask them to paste the key in chat. |
| `Postiz refused the key` | Wrong or revoked key, or `POSTIZ_API_URL` points at another Postiz. The user checks both. |
| `Postiz: too many posts this hour` | Postiz limits its public API per hour. Wait, then publish again; uploads already done are kept. |
| `… reconnect it in Postiz` | The channel's login expired. The user reconnects it in Postiz. |
| `spec-draft works inside an Appeeky Spec repo` | Use `appeeky` or `export`. |
| `… was already sent by Spec` | Make a new deck. |
| `Appeeky …: HTTP 5xx` / network errors | Try once more later. Uploads already done are kept, so retrying continues where it stopped. |

## Schedule

| Message | Do |
|---|---|
| `unknown time zone` | Use a name like Europe/Istanbul or America/New_York, not "GMT+3". |
| `fixed schedules need times` | Add `times`, or use `mode: window`. |
| `no slot for … run plan first` | Run `plan`, then assign. |

## When you are stuck

Tell the user plainly what failed, what you tried, and what they can do. Do not retry the same failing call more than once. Do not work around a safety refusal, such as a private network address, a license or an Appeeky refusal.
