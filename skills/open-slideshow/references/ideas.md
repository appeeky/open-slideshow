# Ideas

The idea queue (`ideas.yaml` in the workspace) collects what to make next, from what is already known. Nothing is sent anywhere to fill it.

`ideas_collect` adds ideas from:

| Source | What it looks for |
|---|---|
| Comments (`appeeky/social/comments.jsonl` in a Spec repo) | Questions people asked under posts |
| Reviews (Spec's `appeeky/reviews/`, or the App Store's recent reviews) | Wishes ("I wish", "please add") and detailed five-star praise |
| The store listing (Spec repo) | Each feature line, as a screenshot slide idea |
| `appeeky/playbook.md` | Listing changes that won, as a post |
| Channels | Topics no deck has used yet |

Each idea keeps the words behind it (`evidence`). Ideas from people come first. The same idea is never added twice.

`ideas_list` shows the queue; `idea_add` adds one the user gives you (or a pattern you saw in `viral_search`); `idea_update` marks one `used` or `skipped`.

## From idea to deck

1. Show the user three or four new ideas and suggest one, with the reason ("three people asked this in comments").
2. Write the deck with `deck_create` and `idea: <id>`; the idea is marked used.
3. Stay true to the evidence: a review's wish is not a promise that the feature exists. Check `brand_context` before saying the app does something. Never quote a review or comment word for word on a slide without the user's yes, and never with the person's name.
