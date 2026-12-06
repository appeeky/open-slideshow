<p align="center"><img src="assets/cover.png" alt="Pixel-art night over mountains: open-slideshow, slideshows your agent writes. Its features with the TikTok and Instagram logos, where it posts through, and five slides open-slideshow rendered, standing in a row on the meadow." width="100%"></p>

# open-slideshow

Make TikTok photo slideshows and Instagram carousels for your app with the coding agent you already use: Claude Code, Codex or Cursor.

Your agent writes the words. open-slideshow renders the slides on your machine, checks them, and gets them to your phone or your accounts. It never calls a model, needs no account, and costs nothing to run.

```sh
npx @appeeky/open-slideshow agent claude     # or codex, cursor
```

Then ask your agent: *"make a TikTok slideshow about how to fall asleep faster"*.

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

## What your agent gets

- **10 themes**, from TikTok-style outlined captions to editorial pages. Your agent shows you all of them in one picture and you pick once.
- **7 templates**: tips, mistakes, story, before / after, ranking, quotes and checklist. Each one sets which slides go in which order and what to write on each. A preview shows all of them in your theme.
- **Your brand, before every deck.** The agent reads what your app does, who it is for, the tone, the claims you never make and every hook you already used. It asks you for anything that is missing.
- **What already works.** With an Appeeky key, your agent finds the most liked TikTok slideshows on your topic, reads their hooks and writes its own on the angles that work ($0.01 a search from your Appeeky balance).
- **Checks before you post**:
  - text that does not fit, or a glyph a font cannot draw;
  - missing images, or photos without a credit;
  - platform limits;
  - phrases that sound machine-written;
  - hooks you already used.
- **Your language.** Fonts for Latin, Cyrillic, Greek and Vietnamese ship with open-slideshow. Fonts for Japanese, Chinese, Korean, Arabic, Hebrew, Thai and Hindi download once, the first time a deck needs them.
- **Photos** from Openverse with no key (CC0, public domain or CC BY), from Unsplash or Pexels with your own key, or from your own files.
- **A posting calendar**: days, a time window or fixed times, with time zones and clock changes handled.
- **Posting is up to you.** Export the images, add them to Photos on macOS and post from your phone, or post and schedule through [Appeeky](https://appeeky.com) with your own key.
- **Detailed skills.** A short flow plus nine guides cover brand, writing, templates, images, languages, review (every lint code), publishing, channels and troubleshooting (every error message). The agent reads a guide only when it needs one.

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
7. **Render and look.** It renders the deck, looks at every slide, fixes what does not read, and shows you the sheet.
8. **Publish, with your yes.** It shows what would happen and waits for you before anything is exported, posted or scheduled.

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

Slide kinds: `cover`, `tip`, `list`, `quote`, `bridge`, `app`, `text`. Set `template: tips` (or another) and lint checks the slides follow it. Words in `*stars*` get the accent.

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

- It reads the app, `appeeky/playbook.md` (brand), the store listing, connected accounts and past posts from Spec.
- It writes decks under `appeeky/social/slides/`.
- It can publish as a Spec draft, which Spec sends after review.

It never changes Spec's own files.

## Files

```
open-slideshow.yaml            app, brand and defaults
decks/<id>/deck.yaml       the slides, caption, hashtags, accounts, time
decks/<id>/renders/        01.jpg … NN.jpg, sheet.jpg, manifest.json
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
open-slideshow publish <deck> --to export|photos|appeeky|postiz|spec-draft --yes
open-slideshow publish --scheduled --to appeeky|postiz --yes   every rendered deck with a time ahead (CI)
open-slideshow plan / due       posting calendar
open-slideshow mcp              the MCP server your agent talks to
```

## Privacy

- Nothing leaves your machine unless you ask: an image search, a viral search, the App Store lookup for your app, or posting. The one exception: the first deck in Japanese, Chinese, Korean, Arabic, Hebrew, Thai or Hindi downloads that script's font from jsDelivr into `~/.cache/open-slideshow` (set `OPEN_SLIDESHOW_OFFLINE=1` to turn it off).
- No telemetry.
- Keys come from your environment (`APPEEKY_API_KEY`, `UNSPLASH_ACCESS_KEY`, `PEXELS_API_KEY`) and are never written to files.

## License

MIT. Fonts: TikTok Sans, Inter, Anton, Instrument Serif and Noto Sans (SIL Open Font License). Emoji: Twemoji (CC BY 4.0). Text shaping: HarfBuzz (MIT).
