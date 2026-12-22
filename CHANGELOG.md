# Changelog

## 0.2.1 (2026-12-22)

- `viral_search` now uses Appeeky API credits: 2 per search, then $0.01 from the balance once the plan's credits run out. The tool description, CLI help, README and skill say so.

## 0.2.0 (2026-12-06)

- Results: `results_sync` brings views, likes, comments, shares and saves back to each deck (from Appeeky, or Spec's posts.jsonl); `results_record` saves numbers read off the app. `insights` shows what beat the usual post by template, theme, slide count, hook kind and posting time, and is part of `brand_context`.
- Hook tests: `hook_test` makes variants of a deck that differ only in the cover; insights calls a winner once each has enough views.
- Screenshot slides: the app's own screen inside a phone. `app_screenshots` finds them in a Spec repo or on the App Store listing.
- Series (`series_next`, `series_list`) with a "Part N/M" label on the cover; `deck_translate` for the same deck in another language; `deck_repost` posts a winner again after 30 days with a new hook.
- Readability: `tiktok-ui`, `small-text`, `photo-contrast`, `busy-photo` and `small-screenshot` checks, and `sheet-safe.jpg` with TikTok's buttons and caption drawn over the slides.
- Brand kit from a website: colours with contrast checked, fonts, logo (`brand_kit`).
- Idea queue filled from comments, reviews, the listing and the playbook (`ideas_collect`, `ideas_list`, `idea_add`, `idea_update`).
- Seven new templates: myth vs fact, this instead of that, things I wish I knew, how-to, comparison, POV and hot takes; every template has example hooks.
- `deck_preview` (a phone preview page and a GIF) and `deck_video` (an MP4, needs ffmpeg).
- Image licenses: `image_license`; an image with an unknown license blocks publishing.
- Fix: in a Spec repo the store listing is read from Spec's yaml files and past posts from their `text`.
- Fix: a line break in a slide's text no longer puts every following word on its own line.
- `tiktok-ui` is also checked against the lines as drawn; numbers can only be recorded for a published deck; hook test variants count once in insights' design groups.

## 0.1.0 (2026-12-06)

First release: the renderer, checks, CLI and MCP server, with the skill for Claude Code, Codex, Cursor and any agent that reads skills.
