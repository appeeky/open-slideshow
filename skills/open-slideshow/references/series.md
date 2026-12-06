# Series

A series is one idea told over several posts: "Part 1: mornings", "Part 2: evenings". People who liked part 1 come back for part 2, and the label on the cover tells new viewers there is more.

`series_next { id, slides, topic, of, label, when }` makes the next part:

- `id` is the last part. The first time, it is the deck that starts the series; that deck becomes part 1.
- The new deck keeps the theme, size, language, template and accounts. You write its slides.
- The cover gets a small label at the top: "Part 2", or "Part 2/3" with `of`. For another language set `label`, e.g. `Bölüm {part}` or `Teil {part}/{of}`.
- A series that has all its parts (`of`) refuses another one.

`series_list` shows each series with its parts, their status and times.

## Writing a series

- Decide the parts up front and say how many on part 1's caption ("3 parts, follow for part 2").
- Each part stands on its own: someone who sees only part 3 still gets something.
- Refer back in one line, not a recap: "Yesterday: mornings. Today: the evening."
- Post parts one to three days apart. Schedule them with `when`, or put them in a channel's slots.
- Run `insights` after part 1. If it did badly, ask the user before making part 2.
