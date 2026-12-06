# Publishing

`deck_publish { id, provider }` without `confirm` shows what would happen and changes nothing. Show that to the user. Call again with `confirm: true` only after they say yes to this deck. "Looks good" about the slides is not a yes to posting; ask.

A deck must be rendered, and unchanged since then. Lint errors block every provider except `export`.

## Providers

### `export`
- Writes the images, `caption.txt` (caption and hashtags) and `credits.txt` (if any photo needs credit) to `exports/<deck>/`.
- Over MCP, `out` must be inside the workspace. From the CLI, any folder works.
- Needs nothing. Use it when the user posts by hand, or uses another tool.

### `photos` (macOS)
- Adds the images to a Photos album "open-slideshow <deck>". It syncs to the user's iPhone through iCloud Photos, and they post from the TikTok or Instagram app.
- The first time, macOS asks to allow control of Photos. Tell the user to click Allow.
- Not available on other systems; use `export` there.

### `appeeky`
- Posts now, or schedules, to TikTok and Instagram accounts the user connected in Appeeky. Needs the user's `APPEEKY_API_KEY` in their environment.
- `accounts` (on the deck or in the call) can be:
  - `tiktok` or `instagram`, when there is one connected account of that kind;
  - `tiktok:all`;
  - `instagram:@handle`;
  - `@handle`;
  - an account id.
  `accounts_list` shows what is connected.
- `when`: an ISO time with a zone, at least a minute ahead, e.g. `2026-12-08T18:30:00+03:00`. Leave it out to post now. Appeeky posts at that time from its servers, so the user's computer can be off.
- TikTok options (`tiktok` on the deck):
  - `privacy`: public, friends, followers or only_me;
  - `disclosure`: none, own_brand or paid_partnership. Use own_brand for the user's own app, and paid_partnership when someone was paid;
  - `inbox_draft: true`: sends the post to the TikTok inbox instead of posting it;
  - `auto_music`;
  - `comments`;
  - `cover_index`.
- Uploads resume: if one image fails, calling again continues where it stopped.
- The same rendered deck is never sent twice. Pass `again: true` only when the user really wants a second post.

### `postiz`
- Posts now, or schedules, through the user's own Postiz (cloud or self-hosted), to the TikTok and Instagram channels they connected there. Use it when the user already schedules with Postiz.
- Needs `POSTIZ_API_KEY` (Postiz: Settings, Public API). For a self-hosted Postiz, also `POSTIZ_API_URL=https://<their-domain>/api/public/v1`.
- `accounts` work as for `appeeky`; `accounts_list { service: "postiz" }` shows the connected channels. Other kinds of channels (X, LinkedIn and so on) are refused: open-slideshow makes photo slideshows for TikTok and Instagram.
- `when` works as for `appeeky`. Postiz posts at that time from its server, so the user's computer can be off (a self-hosted Postiz must be running).
- TikTok options map to Postiz's TikTok settings. `inbox_draft: true` sends the post to the TikTok inbox; duets and stitches are off (they apply to videos only).
- Postiz limits how many posts its public API takes per hour. One deck to several channels is one request.
- Uploads resume and the same rendered deck is never sent twice, as with `appeeky`.

### `spec-draft` (Appeeky Spec repos)
- Writes `appeeky/social/drafts/<deck>.yaml` with the accounts, text, time, media paths and TikTok options. Spec's review and `social push` send it.
- Does not post anything itself and needs no key.
- If the draft was already sent by Spec, it refuses: make a new deck.

## Music and the TikTok inbox

Photo posts with a trending sound reach more people, and the sound can only be picked in the TikTok app. Two ways to get there:
- `tiktok.inbox_draft: true` (appeeky): the post lands in the TikTok inbox. The user adds a sound and posts from the phone.
- `photos` or `export`: the user posts from the phone and picks the sound there.

Mention this when the user cares about reach. `auto_music: true` lets TikTok pick a sound automatically when posting directly.

## Times and zones

- Always confirm the time in the user's zone: "Tuesday 18:30 Istanbul time (15:30 UTC)". Times without a zone are refused.
- "Tonight" or "tomorrow evening": propose a concrete time and confirm it.
- A time in the past or under a minute away is refused. Pick a later time, or post now.

## After publishing

- The result has the post id (appeeky, postiz) or draft file (spec-draft). The deck is marked published and its hook joins the used hooks.
- To change a scheduled post, the user changes or cancels it in Appeeky or Postiz. open-slideshow does not edit sent posts. A new deck with fixes is a new post.
