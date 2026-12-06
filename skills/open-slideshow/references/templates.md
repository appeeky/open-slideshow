# Templates: the shape of a slideshow

A template says which slide kinds come in which order, and what to write on each. `templates_list` returns them with hints. `templates_preview` shows each as a row of example slides in the user's theme. Set `template` on the deck; lint warns `template-shape` when the slides drift from it.

| Template | Shape | Works for |
|---|---|---|
| `tips` | cover → tip ×3–7 → bridge? → app? | Teaching something. Easiest to save and share. |
| `mistakes` | cover → tip ×3–5 (mistake + fix) → bridge? → app? | People already try and fail. Strong comments. |
| `story` | cover → text/quote ×1–2 → list/text ×1–2 → text/tip ×1–2 → bridge? → app? | Founder or user stories. Feels like a person. |
| `before-after` | cover → before → after → list → bridge? → app? | A visible change: a routine, a result, a screen. |
| `ranking` | cover → tip ×3–10 counting down → bridge? → app? | Opinions and comparisons. People argue in comments. |
| `quotes` | cover → quote ×3–6 → bridge? → app? | Mindset content. Real quotes only. |
| `checklist` | cover → list ×1–4 → bridge? → app? | Routines and steps. High saves. |
| `myth-fact` | cover → myth/fact ×3–6 → bridge? → app? | Beliefs people hold. Strong comments. Facts only. |
| `instead` | cover → swap ×3–6 → bridge? → app? | Small habit changes. Easy to save. |
| `wish-i-knew` | cover → lesson ×3–7 → bridge? → app? | Experience. Feels personal. |
| `how-to` | cover → step ×3–7 → bridge? → screen? → app? | Doing one thing, in order. Shows the app with a screenshot. |
| `comparison` | cover → point ×2–5 → verdict → app? | Choosing between options. Fair, specific. |
| `pov` | cover → moment ×2–5 → the fix → app? | A situation the viewer knows, in "you". |
| `hot-takes` | cover → take ×3–6 → bridge? → app? | Opinions the user really holds. Comments. |

Each template also lists example hooks (`templates_list`). Use them for the shape of the hook, never word for word.

The app slide in every template can be preceded by a `screenshot` slide that shows the app (see `screenshots.md`).

## Choosing

- Suggest one, maybe two, with a one-line reason tied to the topic: "Mistakes, because your audience already tries to sleep early and fails."
- `story` and `before-after` need real details. If the user cannot give them, pick `tips` or `checklist` instead of inventing a story.
- `quotes` needs real quotes: the user's own words, their customers' (with permission), or a public person's actual words with the name. Never invent a quote or attribute one to a real person who did not say it.
- In a channel with `content.templates`, rotate: do not use the same template as the channel's last post.
- If nothing fits (e.g. an announcement), leave `template` out. Lint only checks the shape when it is set.

## Writing each one

**tips**
- The cover promises the number.
- Each tip has an actionable title and a body that says why or how.
- Order the tips from easiest to biggest effect, or save the surprising one for last.

**mistakes**
- The tip title is the mistake, in the words people use ("Scrolling in bed").
- The body is the fix, not more blame.

**story**
- Problem: concrete, first person ("three alarms, two coffees").
- What I tried: a list of things that did not work. It makes the turn believable.
- What worked: the turn. If the app is part of it, it comes here or on the app slide. Never as a miracle.

**before-after**
- Start the two text slides with `*Before:*` and `*After:*`.
- Use the same details on both, changed: bedtime then and now, not two different topics.
- "What changed" is a list of 3–5 causes.

**ranking**
- The cover says the direction ("worst to best").
- Use `number` to count down (5, 4, 3, 2, 1) so the best comes last.
- Put the one people will argue about in the middle.

**quotes**
- The quote is the `title`; who said it is `author`.
- Keep quotes short enough to read in two seconds.

**checklist**
- Group the items by when or where ("1 hour before", "In bed").
- 3–5 items per list, each a few words, written so they can be ticked off.

**myth-fact**
- Title `*Myth:* …`, body `*Fact:* …`.
- Only facts the user can stand behind. No "studies show" without the study.

**instead**
- Title "Instead of …", body "try …" and one line of why.

**wish-i-knew**
- First person, one lesson each, with the detail that makes it real ("I bought three planners").

**how-to**
- Steps as actions, in order. The step is the title; how is the body.
- A `screenshot` slide before the app slide shows the screen where the app does the work.

**comparison**
- One thing compared per slide. Be fair, including where the user's app is not the best pick.
- End with who should choose which. Never name a competitor's product unless the user asks and the claims are true.

**pov**
- The cover starts with "POV:" and puts the viewer in the moment.
- Each slide is one beat of what happens next, in "you".

**hot-takes**
- Only opinions the user holds. Ask if unsure.
- One line of why per take, so it starts a discussion, not a fight.

## Drift

`template-shape` is a warning, not an error. If the user wants a different order on purpose, keep their order and leave `template` out, or keep it and tell them lint will keep warning. Do not force the user's content into the shape.
