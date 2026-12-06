# Results: learn what works, test hooks, post again

open-slideshow keeps each published deck's numbers on the deck (`results`) and turns them into advice. Read it before writing new decks; once two or more decks are measured, `brand_context` includes it too.

## Bringing numbers in

`results_sync` fills in views, likes, comments, shares and saves:

| Published with | Where the numbers come from |
|---|---|
| `spec-draft` | `appeeky/social/posts.jsonl`, once Spec has sent the draft and pulled its numbers (`appeeky-spec social pull`) |
| `appeeky` | Appeeky, with the user's `APPEEKY_API_KEY` |
| `photos`, `export`, `postiz` | Nobody can read them for you. Ask the user, then `results_record` |

`results_record { id, platform, views, likes, comments, shares, saves }` saves what the user read off the app. One call per platform; a new call replaces the last one. Never guess numbers.

Run `results_sync` a day or more after posting; TikTok numbers keep growing for about a week.

## Reading insights

`insights` compares measured decks with the median deck (a "lift" of 1.5× means 50% more views than usual) by:

- template, theme, number of slides, size and channel;
- hook kind: a number, a question, "you", POV, "stop/never/don't", a short hook;
- day of the week and hour posted.

It lists what to do more of and less of, the best hooks, hook test winners and decks worth posting again. Groups with one deck are not shown, so the advice says nothing until a few decks are measured. Tell the user how many decks it is based on; five decks are a hint, not a rule.

Use it when you suggest a template or write hooks: "Mistakes decks got 2.1× your usual views, so I wrote this one as mistakes."

## Hook tests

The cover decides most of a slideshow's views. `hook_test { id, hooks: [...], spread_days }` copies a deck once per new hook (variants b, c… ; the deck itself is a). Only the cover changes. `spread_days` schedules each copy that many days after the one before.

- Write hooks that differ in kind, not in one word: a number vs a question vs a POV.
- Post the variants on different days, or on different accounts the same day. Never two variants on one account the same day.
- `insights` calls a winner once every variant has at least 300 views and one has at least 1.2× the next. Until then it says it is waiting, or that there is no clear winner.
- Use the winning hook's kind for the next decks.

## Posting a winner again

A deck that did well can be posted again after 30 days. `deck_repost { id, hook, order }` makes a new deck with:

- a hook nobody has seen (a hook used before is refused);
- optionally the middle slides in a new order (`order` lists every slide index once, cover first).

`insights` lists repost candidates: decks with at least 1.5× the usual views, posted 30 or more days ago, not reposted yet. Post a repost to the same account only once; after that, make something new on the same idea.
