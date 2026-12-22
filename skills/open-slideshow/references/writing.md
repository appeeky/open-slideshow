# Writing slides people swipe

A slideshow is read in about two seconds per slide, with the thumb already moving. Every slide has to earn the next swipe.

## The hook (cover)

- Under 10 words. One line on a phone if possible.
- Specific beats general. "I slept 5 hours a night for two years" beats "My sleep journey".
- Use one of these:
  - a number and a result ("3 habits that fixed my sleep"),
  - a mistake ("You're doing your bedtime wrong"),
  - a confession ("I deleted Instagram for 30 days"),
  - a ranking ("Bedtime habits, ranked"),
  - a save prompt ("Save this bedtime checklist").
- The slides must pay the hook off. If the hook says 5, there are 5.
- No clickbait questions with obvious answers. No "You won't believe…".
- Check `brand_context` for hooks already used. A new angle, not new words on an old one.

## What already works (viral_search)

For a topic the brand has not posted about, or when the user asks what works, call `viral_search` with the words people would type into TikTok's search ("morning routine", "study tips", not "productivity content"). It needs `APPEEKY_API_KEY` and costs 2 Appeeky API credits per search ($0.01 from the balance once the plan's credits run out), so say so before the first one. The same search within the hour is free.

It returns the most liked photo slideshows from the last three months (`since` to change that), with a numbered picture of their covers. Read the covers, then note for the user, in a few lines:

- the angles that repeat (a number and a result, a mistake, a confession, a ranking…),
- how long the hooks are and who they speak to,
- how many slides the top ones have, and what the last slide asks for.

Then write this brand's own hook on the angle that fits it. Never copy a hook word for word, never reuse their images, and never name or imitate the creators: the posts are theirs. Likes and views are TikTok's, for posts by other accounts; they say what people respond to, not what this brand will get.

## Middle slides

- One idea per slide. If you need "and", it may be two slides.
- Title is the point; body is the why or the how, in one or two short sentences.
- Concrete details: times, places, objects, numbers the user gave you. "Phone charging in the kitchen" beats "reduce screen time".
- Write like a person talking to a friend, in the first or second person. Contractions are fine.
- Under ~25 words per slide. Lint warns at 45 (`wordy`).
- Accent with `*stars*` on 1–3 words that carry the point. Not whole sentences, not every slide's first word. A literal star is `\*`.
- Do not number tips yourself; the theme does it. For rankings use `number` (4, 3, 2, 1).

## The app

- Only if the user or the channel wants it (`content.brand`). Usually yes for the user's own app.
- At most one `app` slide, near the end. It shows the icon and name; the title says what the app does for this topic, the body is the call to action from `brand_context`.
- A `bridge` slide before it is optional: one line that turns from the topic to the app because it follows, not because it is an ad.
- Never claim what the app does not do. If brand_context does not say the app does X, do not write that it does.

## Caption and hashtags

- Caption: one or two lines that add something the slides do not say: a question to answer in the comments, a personal line, or "save this for tonight". Not a summary of the slides.
- Hashtags go in `hashtags`, without `#`, 3–5 relevant ones. Not in the caption (lint: `hashtags-twice`).
- Instagram captions are at most 2,200 characters; TikTok's 4,000. Keep it far shorter.
- If any photo is CC BY, credit the authors in the caption (lint: `attribution`). Write "Photos: Name, Name (CC BY)".

## Phrases that sound machine-written

`brand_context` lists them under **Do not write**. Common ones are "unlock", "elevate", "game-changer", "dive into", "seamless", "journey" and "in today's fast-paced world". Write the plain thing instead: "unlock better sleep" becomes "sleep better".

Also avoid:
- Rhetorical triplets ("Simple. Fast. Powerful.").
- Starting every slide the same way.
- Em-dash chains.
- Exclamation marks on every line.
- Emoji on every slide. One or two in a deck is plenty, and only where a person would use one.

## Truth

- Only facts from `brand_context` or the user. No invented statistics, studies, user counts, ratings, prices or before/after numbers.
- A story or before/after deck is the user's or a real user's story. Ask for the details ("what time did you go to bed before?") rather than inventing them.
- Health, money, legal, and results claims: only what `claims_allowed` says. When in doubt, write about habits and feelings, not outcomes.

## Rewrites

- When the user says "make it punchier", shorten. Cut words before changing the idea.
- When the user rewrites a slide themselves, keep their words exactly. Fix only what lint flags, and say what you changed.
- When the user rejects a hook, offer three different angles, not three versions of the same one.
