# Languages

Set the deck's `language` (e.g. `tr`, `de`, `ja`, `zh-TW`, `ar`, `pt-BR`). It decides more than words:

- **Upper case**: `bold-poster` writes in capitals. Turkish needs `tr`, so i becomes İ, not I.
- **Chinese and Japanese characters**: the same character looks different in Japan, China, Taiwan and Korea. `ja`, `zh` (Simplified), `zh-TW` or `zh-HK` (Traditional) and `ko` pick the right font.
- **Line breaks**: Thai has no spaces between words. open-slideshow finds the word boundaries itself.

## What is supported

| Scripts | Fonts |
|---|---|
| Latin (incl. Turkish, Vietnamese, Polish…), Cyrillic, Greek | Ship with open-slideshow |
| Japanese, Chinese (Simplified and Traditional), Korean | Downloaded once on first use (~1.5 MB each) |
| Arabic, Hebrew (right to left), Thai, Hindi and other Devanagari languages | Downloaded once on first use (10–80 KB) |

Fonts are cached in `~/.cache/open-slideshow/fonts`. The first render in a new script needs internet.

Not supported yet: Bengali, Tamil, Telugu, Gujarati, Punjabi, Ethiopic, Khmer, Georgian, Armenian and others. Lint reports `missing-glyphs` with the letters it cannot draw. Tell the user that language is not supported yet, and offer English or another language they post in. Do not transliterate their language into Latin letters unless they ask.

## Right to left (Arabic, Hebrew)

- Lines read right to left, and left-aligned themes align them to the right automatically.
- Numbers, Latin words and the app's name can sit inside an Arabic line. Their order is handled.
- List bullets move to the right side.
- Write the `*accent*` around the Arabic or Hebrew words as usual.

## Lint codes for languages

- `font-download` (error): a script font could not be downloaded, usually because the machine is offline or `OPEN_SLIDESHOW_OFFLINE=1` is set. Ask the user to connect and render again.
- `missing-glyphs` (error): no font can draw some letters. Change the text, or tell the user the language is not supported.
- `font-fallback` (warning): the theme's own font lacks some letters, so they are drawn in Inter. Instrument Serif (`magazine-cream`, `editorial-ink`) has no Cyrillic or Greek, and Anton (`bold-poster`) has no Cyrillic. Suggest a TikTok Sans or Inter theme if it looks uneven.
- `emoji-shaped` (warning): emoji next to Arabic, Hebrew, Thai or Hindi text are not drawn yet. Move the emoji to a slide or line without that script, or drop them.

## Writing in another language

- Write natively, not as a translation of English slides. Use the hooks and phrases people actually use on TikTok in that language.
- Check text length after writing: German and Finnish run long. Lint's `text-overflow` and `word-cut` tell you when a word does not fit.
- Hashtags in the post's language. Add one English tag only if the audience uses it.
- `banned-phrase` only knows English phrases. In other languages, avoid their equivalents yourself ("unlock", "game-changer", "journey" in translation).
- If the user writes to you in one language but posts in another, write the slides in the posting language. Ask if unclear.

## The same deck in another language

When a deck did well, or the app's store has several languages, `deck_translate { id, language, slides, caption, hashtags }` makes the same deck in another language (id `<deck>-<language>`):

- Give every slide's translated words in order: the same number of slides, the same kinds, the same number of list items. Images, crops and numbers stay.
- Translate the idea, not word for word. Rewrite the hook so it works in that language, and keep it short.
- Caption and hashtags in that language. Accounts and time can differ (`accounts`, `when`): a German deck goes to the German account.
- In a Spec repo, `brand_context` lists the store's languages. Suggest those first.
- Render and look: German runs long, and scripts like Japanese or Arabic may need a theme with TikTok Sans or Inter.
