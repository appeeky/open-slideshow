<p align="center"><img src="assets/cover.png" alt="Pixel-art night over mountains: open-slideshow, slideshows your agent writes. Its features with the TikTok and Instagram logos, where it posts through, and five slides open-slideshow rendered, standing in a row on the meadow." width="100%"></p>

# open-slideshow

Make TikTok photo slideshows and Instagram carousels for your app with the coding agent you already use: Claude Code, Codex or Cursor.

Your agent writes the words. open-slideshow renders the slides on your machine, checks them, and gets them to your phone or your accounts. It never calls a model, needs no account, and costs nothing to run.

And it learns what works for your app. Views and likes come back to each deck, so your agent sees which hooks, templates and posting times beat your usual post. It tests hooks against each other, turns a post that did well into part 2 or another language, puts your app's real screens in a phone, and finds the next idea in your comments and reviews.

**Set up with skills**, in any agent that reads skills (Claude Code, Codex, Cursor and more):

```sh
npx skills add appeeky/open-slideshow
```

Then ask your agent: *"make a TikTok slideshow about how to fall asleep faster"*. The first time, it gives you the one command that adds open-slideshow's tools (the MCP server) to your agent.

Or set up the skill and the tools in one go:

```sh
npx @appeeky/open-slideshow agent claude     # or codex, cursor
```

More ways, including the Claude Code plugin, are under [Set up your agent](#set-up-your-agent).

## What it makes

Every picture below was written by an agent and rendered by open-slideshow. The photos are CC0 photos found through open-slideshow's own image search.

**Tips** · `tiktok-classic`, the outlined captions people use on TikTok
![Tips slideshow in the tiktok-classic theme](assets/examples/morning.jpg)

**Mistakes** · `bold-poster`, condensed capitals with one word on an accent block
![Mistakes slideshow in the bold-poster theme](assets/examples/night.jpg)

**Checklist** · `magazine-cream`, a serif headline over the photo, then the lists
![Checklist carousel in the magazine-cream theme](assets/examples/reset.jpg)

**Ranking** · `pastel-pop`, no photos needed
![Ranking carousel in the pastel-pop theme](assets/examples/study.jpg)

**In Japanese** · `soft-shadow`, lines broken between phrases, not inside words
![Japanese slideshow in the soft-shadow theme](assets/examples/asa.jpg)

## What's included

Everything runs on your machine. The **Needs** column says when something needs more than open-slideshow itself.

### Write

| Feature | What it does | Tools | Needs |
|---|---|---|---|
| Brand context | Before every deck the agent reads what your app does, who it is for, the tone, the claims you never make and every hook you already used, and asks for what is missing | `brand_context`, `brand_set` | |
| Brand kit | Colours (contrast checked), fonts and logo from your website, proposed before anything is saved | `brand_kit` | |
| 14 templates | Tips, mistakes, story, before / after, ranking, quotes, checklist, myth vs fact, this instead of that, things I wish I knew, how-to, comparison, POV, hot takes. Each sets the slide order, what goes on each slide and example hooks | `templates_list`, `templates_preview` | |
| Idea queue | Ideas from questions in comments, wishes and praise in reviews, your listing's features and channel topics, with the words behind each | `ideas_collect`, `ideas_list`, `idea_add` | |
| What already works | The most liked TikTok slideshows on your topic, to study their hooks (2 API credits a search) | `viral_search` | Appeeky key |
| Languages | Latin, Cyrillic, Greek and Vietnamese built in; Japanese, Chinese, Korean, Arabic, Hebrew, Thai and Hindi download once | | |

### Design

| Feature | What it does | Tools | Needs |
|---|---|---|---|
| 10 themes | TikTok-style outlined captions to editorial pages, all in one picture so you pick once | `themes_preview` | |
| Photos | Search and import, with license and author kept: Openverse (no key), Unsplash, Pexels, or your own files | `image_search`, `image_import` | Unsplash or Pexels key (optional) |
| Screenshot slides | Your app's own screen inside a phone, from your repo or your App Store listing | `app_screenshots` | |
| Preview | The deck on a phone you can swipe, with TikTok's buttons on a toggle, plus a GIF for a pull request | `deck_preview` | |
| Video | The slides as an MP4 for Reels and Shorts | `deck_video` | ffmpeg |

### Check

| Feature | What it does | Tools | Needs |
|---|---|---|---|
| Lint before posting | Text that does not fit, missing glyphs, platform limits, phrases that sound machine-written, hooks you already used | `deck_render`, `deck_lint` | |
| Readability | Words under TikTok's buttons and caption, small text, photos too bright or busy behind the words; a sheet with TikTok's buttons drawn on | `deck_render` (`safe_zones`) | |
| Image rights | Every image keeps its license; one nobody said you may post blocks publishing | `image_license` | |

### Post

| Feature | What it does | Tools | Needs |
|---|---|---|---|
| Export | The images, caption and credits in a folder | `deck_publish` | |
| Photos | The images in a Photos album, to post from your phone with a trending sound | `deck_publish` | macOS |
| Post and schedule | To your TikTok and Instagram accounts, now or at a time | `deck_publish` | Appeeky or Postiz key |
| Spec draft | A draft file that Appeeky Spec sends after review | `deck_publish` | Appeeky Spec repo |
| Posting calendar | Channels with days, a time window or fixed times, time zones handled; a weekly run on GitHub Actions | `channel_save`, `plan`, `due` | |

### Learn

| Feature | What it does | Tools | Needs |
|---|---|---|---|
| Results | Views, likes, comments, shares and saves back on each deck, or typed in for posts made from your phone | `results_sync`, `results_record` | Appeeky key or Spec repo for automatic sync |
| Insights | Which templates, themes, hook kinds and posting times beat your usual post, the best hooks, decks worth posting again | `insights` | |
| Hook tests | The same deck with up to five covers, posted on different days; a winner only once each has enough views | `hook_test` | |
| Series | Part 2 with the same look and a "Part 2/3" label | `series_next`, `series_list` | |
| Translations | The same deck in another language with the same photos | `deck_translate` | |
| Reposts | A deck that did well, again after 30 days with a new hook | `deck_repost` | |

### For your agent

| Feature | What it does |
|---|---|
| MCP server | Every tool above, for Claude Code, Codex, Cursor or any MCP client |
| Skill | A short flow plus fourteen guides (brand, writing, templates, images, languages, review, publishing, channels, results, series, screenshots, video, ideas, troubleshooting), read only when needed |
| CLI | The same things from a terminal or CI (`open-slideshow help`) |

## Set up your agent

<img src="assets/sections/setup.gif" alt="A terminal typing the open-slideshow plugin install, then asking for a TikTok slideshow, over a pixel-art night meadow with the coding agents." width="100%">

open-slideshow is two things your agent needs: an **MCP server** (the tools) and a **skill** (how to use them well). Pick one way to install both.

### Claude Code

As a plugin, which installs the skill and the MCP server together:

```
/plugin marketplace add appeeky/open-slideshow
/plugin install open-slideshow@open-slideshow
```

Or with the CLI, in your project:

```sh
npx @appeeky/open-slideshow agent claude
claude mcp add open-slideshow -- npx -y @appeeky/open-slideshow mcp
```

This writes `.claude/skills/open-slideshow/` (the skill and its guides).

### Codex

```sh
npx @appeeky/open-slideshow agent codex
```

This adds the skill to `AGENTS.md`. Add the MCP server to `~/.codex/config.toml`:

```toml
[mcp_servers.open-slideshow]
command = "npx"
args = ["-y", "@appeeky/open-slideshow", "mcp"]
```

### Cursor

```sh
npx @appeeky/open-slideshow agent cursor
```

This writes `.cursor/rules/open-slideshow.mdc` and adds the server to `.cursor/mcp.json`.

### Any agent that reads skills

The skill is a plain folder, `skills/open-slideshow/`, with `SKILL.md` and `references/`. Install it with the skills CLI:

```sh
npx skills add appeeky/open-slideshow
```

Or copy the folder into your agent's skills folder. Then add the MCP server: `npx -y @appeeky/open-slideshow mcp` (stdio).

### Your app

In a new folder, tell open-slideshow about your app once:

```sh
npx @appeeky/open-slideshow init --name "Your App" --app-store-id 123456789
```

With an App Store id, it reads your listing and imports your icon for the app slide. Your agent asks for the rest (audience, tone, the claims you never make) the first time.

## How a deck gets made

1. **Brand.** The agent reads `brand_context` and asks you what it does not know.
2. **Theme.** It shows you all 10 themes in one picture. You pick once.
3. **What works.** For a new topic, it looks at the most liked slideshows on TikTok first (with an Appeeky key).
4. **Template.** It suggests a shape that fits the topic, and can show you previews.
5. **Write.** It writes the deck in your brand's voice.
6. **Photos.** It searches for photos, shows you the thumbnails and imports the ones that fit.
7. **Render and look.** It renders the deck, looks at every slide, fixes what does not read, and shows you the sheet. A phone preview shows it the way your viewers will see it.
8. **Publish, with your yes.** It shows what would happen and waits for you before anything is exported, posted or scheduled.
9. **Learn.** Once the numbers are in, it tells you what worked and suggests the next deck: a hook test, part 2, a translation or a repost.

## A deck

```yaml
id: fall-asleep-faster
theme: tiktok-classic
size: "4:5"
slides:
  - kind: cover
    title: How I fall asleep in *10 minutes* now
    image: 3f2a9c0d1e4b5a6c.jpg
  - kind: tip
    title: Write tomorrow's list *before* bed
    body: Your brain stops rehearsing it at 2am.
  - kind: list
    title: The last 30 minutes
    items: [Lights low, Phone across the room, Same playlist every night]
  - kind: app
    title: I use *Your App* for it
    body: Free on the App Store.
caption: Save this for tonight.
hashtags: [sleep, sleeptips]
accounts: [tiktok]
```

Slide kinds: `cover`, `tip`, `list`, `quote`, `bridge`, `app`, `text`, `screenshot`. Set `template: tips` (or another) and lint checks the slides follow it. Words in `*stars*` get the accent.

## Posting and scheduling

<img src="assets/sections/posting.gif" alt="open-slideshow scheduling a deck through Appeeky, its four slides, and notifications from Appeeky, Postiz and GitHub as posts go out." width="100%">

| | Needs | What happens |
|---|---|---|
| `export` | nothing | The images, `caption.txt` and `credits.txt` go to a folder |
| `photos` | macOS | The images go to a Photos album. Post from your phone and add a trending sound there |
| `appeeky` | `APPEEKY_API_KEY` | Posts now, or at a time, to the TikTok and Instagram accounts you connected in Appeeky. Scheduled posts go out from Appeeky's servers, so your computer can be off |
| `postiz` | `POSTIZ_API_KEY` (and `POSTIZ_API_URL` when self-hosted) | Posts now, or at a time, to the TikTok and Instagram channels you connected in your Postiz, cloud or self-hosted |
| `spec-draft` | an Appeeky Spec repo | A draft file that Spec sends after review |

A **channel** is a posting plan: accounts, days, a time window, a time zone and content rules. The simplest rhythm is weekly:

1. Ask your agent to "prepare next week's posts".
2. Look at the sheets.
3. Say yes. Everything is scheduled.

### On GitHub Actions

The same week can run without your laptop. Two example workflows are in [`examples/github-actions`](examples/github-actions):

- **`open-slideshow-prepare.yml`**, every Monday: your agent plans the week, writes and renders a deck for every slot, fixes the lint errors and opens a pull request. Nothing is posted.
- **`open-slideshow-schedule.yml`**, when you merge: `open-slideshow publish --scheduled --to appeeky --yes` schedules every rendered deck with a time still ahead. Appeeky posts each one at its time. With Postiz, change it to `--to postiz` and set the `POSTIZ_API_KEY` secret (and `POSTIZ_API_URL` when self-hosted).

Merging the pull request is your yes. Add `ANTHROPIC_API_KEY` and `APPEEKY_API_KEY` as repository secrets.

## Inside an Appeeky Spec repo

<img src="assets/sections/spec.gif" alt="The files open-slideshow reads and writes in an Appeeky Spec repo, appearing one by one: the spec, the playbook, and a deck with its renders and draft." width="100%">

open-slideshow is a standalone tool. If it finds `appeeky.spec.yaml`, it works inside the Spec repo:

- It reads the app, `appeeky/playbook.md` (brand), the store listing and its languages, connected accounts and past posts from Spec.
- Ideas come from Spec's reviews and comments; screenshot slides use the screenshots in `appeeky/screenshots/`.
- Results come from Spec's `appeeky/social/posts.jsonl` once Spec has sent a draft and pulled its numbers.
- It writes decks under `appeeky/social/slides/`.
- It can publish as a Spec draft, which Spec sends after review.

It never changes Spec's own files.

## Files

```
open-slideshow.yaml            app, brand and defaults
decks/<id>/deck.yaml       the slides, caption, hashtags, accounts, time
decks/<id>/renders/        01.jpg … NN.jpg, sheet.jpg, sheet-safe.jpg, manifest.json,
                           preview.html, preview.gif, video.mp4 when made
ideas.yaml                 the idea queue
channels/<id>.yaml         a posting plan: schedule, content rules, design
images/<hash>.jpg/.json    imported images with their license and author
.open-slideshow/               plan, history, cache
```

## CLI

```
open-slideshow brand            what the agent knows about your app
open-slideshow themes           a picture of all themes
open-slideshow templates        a picture of the slideshow shapes
open-slideshow render <deck>    render to JPEGs
open-slideshow lint <deck>      check a deck
open-slideshow viral <topic>    the most liked TikTok slideshows on a topic (Appeeky key)
open-slideshow preview <deck> --gif   a phone preview page and a GIF
open-slideshow video <deck>     an MP4 for Reels and Shorts (needs ffmpeg)
open-slideshow screenshots      import the app's screenshots
open-slideshow brand-kit <url>  colours, fonts and logo from your website (--apply to save)
open-slideshow license <ref> <license>   record who may post an image
open-slideshow results sync     views and likes for published decks
open-slideshow insights         what worked: hooks, templates, themes, times, hook tests
open-slideshow ideas collect    ideas from comments, reviews and your listing
open-slideshow series           series and their parts
open-slideshow publish <deck> --to export|photos|appeeky|postiz|spec-draft --yes
open-slideshow publish --scheduled --to appeeky|postiz --yes   every rendered deck with a time ahead (CI)
open-slideshow plan / due       posting calendar
open-slideshow mcp              the MCP server your agent talks to
```

## Privacy

- Nothing leaves your machine unless you ask: an image search, a viral search, the App Store lookup for your app (and its reviews and screenshots), reading your website for a brand kit, fetching post results, or posting. The one exception: the first deck in Japanese, Chinese, Korean, Arabic, Hebrew, Thai or Hindi downloads that script's font from jsDelivr into `~/.cache/open-slideshow` (set `OPEN_SLIDESHOW_OFFLINE=1` to turn it off).
- No telemetry.
- Keys come from your environment (`APPEEKY_API_KEY`, `UNSPLASH_ACCESS_KEY`, `PEXELS_API_KEY`) and are never written to files.

## License

MIT. Fonts: TikTok Sans, Inter, Anton, Instrument Serif and Noto Sans (SIL Open Font License). Emoji: Twemoji (CC BY 4.0). Text shaping: HarfBuzz (MIT).
