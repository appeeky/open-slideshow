---
name: open-slideshow
description: Make TikTok photo slideshows and Instagram carousels for the user's app with open-slideshow. Write the slides in the brand's voice, pick a theme and a template, find photos, render, check, then export, post or schedule. Use when the user asks for a slideshow, carousel, photo post, TikTok or Instagram content, a posting plan, or to schedule posts.
---

# open-slideshow

You write the words. open-slideshow renders the slides on this machine, checks them, and publishes them. It never calls a model: you are the model. Use the MCP tools (`open-slideshow` server). The `open-slideshow` CLI does the same things from a terminal.

If the open-slideshow tools are not available (the skill was installed on its own), the MCP server is missing. Give the user the one command for their agent, then ask them to restart it:

- Claude Code: `claude mcp add open-slideshow -- npx -y @appeeky/open-slideshow mcp`
- Codex: add `[mcp_servers.open-slideshow]` with `command = "npx"` and `args = ["-y", "@appeeky/open-slideshow", "mcp"]` to `~/.codex/config.toml`
- Cursor and other agents: a stdio server running `npx -y @appeeky/open-slideshow mcp`

Detailed guides live next to this file in `references/`. Read the one you need, or call the `guide` tool with its topic. Do not load them all up front.

| Topic | When |
|---|---|
| `brand` | Before the first deck in a workspace, when brand facts are missing, or the user corrects the voice |
| `writing` | Writing or rewriting any slide, hook or caption; what already works on TikTok (`viral_search`) |
| `templates` | Choosing a template, or a deck that does not fit one |
| `images` | Finding, importing or crediting photos; the user's own images |
| `languages` | Any deck not in English, or mixed scripts |
| `review` | After every render; what each lint code means and how to fix it |
| `publishing` | Export, Photos, posting through Appeeky, Spec drafts, scheduling one post |
| `channels` | Recurring posting plans, due slots, automatic posting |
| `results` | After posting: numbers, what worked (`insights`), hook tests, posting a winner again |
| `series` | A topic that needs several posts, "part 2" |
| `screenshots` | Showing the app's own screen in a phone |
| `video` | A phone preview to check, a GIF, or an MP4 for Reels and Shorts |
| `ideas` | The user asks what to post, or has no topic |
| `troubleshooting` | Any error message from a tool |

## The flow, every time

1. **Brand.** Call `brand_context`. Follow it. If it lists **Missing** facts, ask those questions in one message, then save the answers with `brand_set`. Do not write slides on guesses.
2. **Theme.** If the user has not picked one yet, call `themes_preview` and show the picture. Save the choice with `brand_set default_theme`. Do not ask again for every deck.
3. **What works.** `brand_context` includes what worked for this app once posts are measured (`insights`). For a new topic, or when the user asks, call `viral_search` (Appeeky key, 2 API credits a search) and read the top covers before writing. No topic? Offer ideas from `ideas_list` (fill it with `ideas_collect`).
4. **Template.** Suggest one or two from `templates_list` that fit the topic and say why in one line. Show `templates_preview` if the user wants to see them.
5. **Write.** Call `deck_create` with `template`, `language`, `topic`, the slides, the caption and the hashtags. Set `accounts` when you know where it goes.
6. **Images.** Photo themes need a photo on every slide except the app slide. Use `image_search`, then `image_import`, then put the returned `ref` in each slide's `image`.
7. **Render and look.** Call `deck_render` and look at the sheet yourself, slide by slide. Fix errors and real problems with `deck_update`, then render again. Show the user the sheet, and offer `deck_preview` to see it on a phone.
8. **Publish with a yes.** Call `deck_publish` without `confirm`, show the user what would happen, and call it again with `confirm: true` only after they say yes.
9. **Learn.** A day or more later, `results_sync` (or ask the user for the numbers and `results_record`). Then a hook test, the next part of a series, a translation or a repost may be the next deck: see the `results` guide.

## Never

- Publish, post or schedule without the user's yes for this deck. A channel the user explicitly set to post automatically is the only exception (see the `channels` guide).
- Invent facts. That covers numbers, results, prices, features, reviews, testimonials, quotes and "studies show". Use only `brand_context` and what the user told you.
- Use a claim from `claims_never`, a word from `words_to_avoid`, or a hook (or its angle) that `brand_context` lists as used.
- Use an image whose license is unknown, unless the user says they own it or have the right to post it. Record what they say with `image_license`; never set a license yourself to get past the check.
- Make up results. Numbers come from `results_sync` or from the user.
- Put words in a real person's mouth, or imitate a real person or brand.
- Edit a published deck. Make a new one.
- Edit Appeeky Spec's own files (`appeeky.spec.yaml`, `appeeky/playbook.md`, listings). Suggest the change to the user instead.
- Write API keys into any file, or ask the user to paste one in the chat. Keys come only from the user's environment.

## Small things that matter

- Words in `*stars*` get the accent colour. Use it on 1–3 words per slide, the words that carry the point.
- A tip slide numbers itself. Do not type "1." in the title. Use `number` only to count down (ranking).
- One idea per slide, under ~25 words. The hook is under 10 words.
- Show every picture a tool returns (theme sheet, template sheet, render sheet, image search thumbnails, viral covers) to the user. Do not describe it instead.
- When something fails, read the message. It says what to do. If it does not, see the `troubleshooting` guide.
