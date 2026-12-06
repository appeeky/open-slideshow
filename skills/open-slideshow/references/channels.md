# Channels: a posting plan

A channel is a plan for one set of accounts. It says where to post, when, about what, and in which look. It lives in `channels/<id>.yaml`. Channels start disabled.

```
channel_save { channel: {
  id: "sleep-tiktok", name: "Sleep tips on TikTok",
  accounts: ["tiktok:@sleepyapp"],
  schedule: { mode: "window", days: ["mon","wed","fri"], per_day: 1,
              window: { start: "18:00", end: "21:00" }, timezone: "Europe/Istanbul",
              prepare: "day_before", min_gap: 45 },
  content: { audience: ["students"], language: "tr", slide_count: 6, brand: true, bridge: false,
             topics: ["bedtime routine", "naps"], never: ["melatonin dosage"], templates: ["tips","mistakes","checklist"] },
  design: { theme: "tiktok-classic", size: "4:5" },
  hashtags: ["uyku"], tiktok: { privacy: "public", disclosure: "own_brand" },
  enabled: true } }
```

## Schedule

- `mode: "window"` picks times inside the window, spread out and different each day, at least `min_gap` minutes apart. `mode: "fixed"` uses `times` exactly.
- `timezone` must be a real zone name, such as Europe/Istanbul or America/New_York. Clock changes are handled. A time that does not exist on that day moves forward, with a note.
- `prepare` sets when a deck is due before its post time. The options are `day_before`, `{ hours_before: N }` or `at_post_time`.
- If the window is too short for `per_day` posts with `min_gap`, slots are spread evenly and the plan says so.

## Running the plan

1. `plan { days: 7 }` works out the slots for enabled channels and saves them.
2. `due` lists the slots that need a deck now, with the channel's rules.
3. For each due slot:
   1. Call `brand_context`.
   2. Write a deck for the channel's `content`. Respect its audience, language and topics, never write about anything under `never`, and use a different template than last time.
   3. Render it and look at it.
   4. Call `slot_assign { channel, at, deck }`. This sets the deck's time, accounts and TikTok options from the channel.
   5. Publish it. See below.
4. `plan_show` shows the whole plan and which slots have decks.

## Posting automatically or not

- **Default: not automatic.** Prepare the decks, render them, then show the user all the sheets with their times in one message. Publish each one only after their yes. The user can approve a whole week at once.
- **Automatic**: only when the user has said in plain words that this channel may post without asking, e.g. "post these without asking me". Even then:
  - Publish with `appeeky` (or `postiz`, when the user schedules with Postiz) and the slot's `when`, so the post goes out at the right time even if this machine is off.
  - Never auto-post a deck with lint errors, a `repeat-hook` warning, or a photo of unknown license.
  - Tell the user afterwards what was scheduled.
- In a Spec repo, use `spec-draft`. Spec's review decides what gets sent.

## Running it regularly

open-slideshow does not run by itself. Writing needs you, the agent. Choose one:

- **Batch, recommended**: once a week, the user asks "prepare next week's posts". You fill every slot for the week, they review the sheets, and everything is scheduled in Appeeky. Their computer can be off afterwards.
- **A scheduled agent run**: the user schedules their agent, for example with a cron job running their agent headless, or their agent's own scheduler. The run does steps 1–3 above. Only with automatic posting allowed, or with drafts left for review.
- **GitHub Actions**: the repo's examples/github-actions has two workflows. One runs the agent every Monday to prepare the week and opens a pull request; nothing is posted. Merging it runs `open-slideshow publish --scheduled --to appeeky --yes` (or `--to postiz`), which schedules only rendered decks with a time still ahead. When you run inside that workflow, do not publish: assign each deck to its slot and stop. The merge is the user's yes.

`prepare: at_post_time` only works if an agent run happens at that time. With the batch approach, use `day_before` or `hours_before`.

## Edge cases

- **Nothing enabled.** `plan` says "no enabled channels". Turn the channel on with `channel_save { channel: { id, enabled: true } }`.
- **Slot already has a deck.** `slot_assign` refuses. Pick another slot, or the user removes the old deck's time.
- **Deck already in another slot.** `slot_assign` refuses. Make a new deck.
- **Missed slot.** The machine was off and the slot time passed. It stays in the plan without a deck. Tell the user, and offer to post the deck later or skip that slot.
- **Changed channel.** Run `plan` again after changing a channel's schedule. Slots that already have decks are kept.
