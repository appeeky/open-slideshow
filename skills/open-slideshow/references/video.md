# Preview and video

## Preview on a phone

`deck_preview { id, gif }` writes `renders/preview.html`: the deck on a phone you can swipe (or use the arrow keys), with the caption under it and a button that shows where TikTok's buttons and caption cover the slides. Tell the user to open it in a browser before posting.

With `gif: true` it also writes `renders/preview.gif`, a small looping preview to put in a pull request, a message or a doc.

Render first: both use the rendered slides, and refuse a deck changed since its last render.

## Video

`deck_video { id, seconds, fade, size }` turns the rendered slides into `renders/video.mp4`: each slide for `seconds` (default 2.5), a soft fade between them (`fade`, default 0.35; 0 cuts), 9:16, H.264, no sound.

- Use it for Instagram Reels, YouTube Shorts and TikTok video posts, where a photo post is not possible or the user wants both.
- Music is added in the app when posting: trending sounds are only available there.
- 2–3 seconds a slide suits short text. Give slides with more words more time, or split them.
- It needs ffmpeg on the user's machine. If it is missing, the message says how to install it (or set `FFMPEG_PATH`). Do not install it yourself without asking.
