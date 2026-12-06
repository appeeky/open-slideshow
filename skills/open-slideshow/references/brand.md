# Brand: know the app before writing

`brand_context` returns everything open-slideshow knows about the app and its voice, as one markdown page. Call it before every deck, not once per conversation: the hooks already used change after every post.

## What it contains

- **App**: name, one-liner, and the App Store listing (description, category, rating) when there is an App Store id.
- **Voice**: audience, tone, voice examples, words to use, words to avoid.
- **Claims**: `claims_allowed` (safe to say) and `claims_never` (never say or imply).
- **Call to action**: the line used on app slides, e.g. "Free on the App Store".
- **Spec playbook**: in an Appeeky Spec repo, `appeeky/playbook.md` is included. It is the main source there.
- **Hooks already used**: from earlier decks, publish history and (in Spec) past posts, with views and likes when known.
- **Do not write**: phrases that sound machine-written, plus the user's own additions.
- **Missing**: facts it needs and the questions to ask.

## When facts are missing

Ask all of the questions under **Missing** in one message. Keep them as written; they are short on purpose. Then save the answers:

```
brand_set { brand: { one_liner, audience, tone: [...], claims_never: [...], cta } }
```

- Lists replace the old list. To add one item, send the full list with the new item in it.
- If the user does not know or does not care ("just write something"), write the deck anyway with neutral claims. Tell them in one line which facts would make it better. Do not invent a one-liner or an audience.
- In a Spec repo, suggest adding the answers to `appeeky/playbook.md`. Save them with `brand_set` too, so this workspace has them.

## App Store id

- If the app is on the App Store and there is no id, ask for the App Store link or id. Save it with `brand_set app_store_id`. open-slideshow then reads the listing and imports the icon for app slides.
- In a Spec repo the id comes from `appeeky.spec.yaml`, and `brand_set app_store_id` refuses. That is expected.
- Android-only apps: leave the id out. Import the icon with `image_import path` and set `brand_set { brand: { icon: <ref> } }`.
- The lookup is cached for 7 days. If the user just changed the listing, tell them the slides may use the older text until then.

## Using the brand while writing

- **Tone** decides the words: "blunt" means short, no softeners; "warm" means second person and kind; "nerdy" means exact numbers and terms (only real ones).
- **Voice examples** are the best signal. Match their sentence length and punctuation.
- **Audience** decides the examples: write about one person's real day, not "users".
- **claims_never** covers implications too. "Never claim medical results" also rules out "cured my insomnia" and "doctors recommend".
- **words_to_avoid** are errors in lint, not style notes.
- Respect the user's own words over brand_context when they conflict in the conversation. Offer to save the change with `brand_set`.

## Hooks already used

- Do not reuse a hook or its angle. "Why I stopped snoozing" and "I quit the snooze button" are the same hook.
- If the list shows views or likes, lean toward angles that did well, with new words. Say which past post you are building on.
- Lint warns `repeat-hook` when the cover matches a past one after normalising case and punctuation.

## Colours and icon

- Brand colours (`colors: {bg, fg, accent}`) replace a page theme's colours. On photo themes only the accent changes.
- Lint checks contrast. A `contrast` error means the text will not read on a phone. Pick darker text or a lighter page; do not ignore it.
- `brand_set { brand: { icon } }` needs a ref from `image_import`, not a path or URL.

## Brand kit from the website

`brand_kit { url }` reads the app's website (or, without `url`, the seller site on its App Store listing, and in a Spec repo any colours in `appeeky/playbook.md`) and proposes:

- colours: background, text and accent, with text contrast checked;
- the fonts the site uses, and the theme closest to them;
- the logo (Apple touch icon, a large icon, or the share image).

Show the proposal to the user first. `brand_kit { apply: true }` saves the colours and, if there is no icon yet, imports the logo as the icon (license `own`). Only public https pages are read.
