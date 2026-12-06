# App screenshots in a phone

A `screenshot` slide shows the app's own screen inside a phone, with a line of text above it. Use it to show the feature the slide talks about: a slideshow that shows the real app is more believable than one that only describes it.

```json
{ "kind": "screenshot", "title": "Mix *rain* and *fan* in one tap", "image": "<ref>" }
```

The title is optional; leave it out to show only the phone, larger.

## Finding the screenshots

`app_screenshots` imports the app's screenshots and returns a sheet to pick from:

- In an Appeeky Spec repo, from `appeeky/screenshots/` (the largest iPhone size, the store's main language first; pass `locale` for another).
- Otherwise from the App Store listing, using the App Store id in the brand.

They are saved with license `own`. A screenshot the user sends can be imported with `image_import` (path); ask whether it is their app.

## Good screenshot slides

- One or two per deck: after the problem, when the app is the answer, or in a how-to step. Not on the cover.
- Pick the screen that shows the point of the slide, not the home screen.
- Store screenshots often have marketing text and frames on them already. Prefer a plain screen; if only marketed ones exist, use one whose words do not fight the slide's.
- Keep the title short. Long text makes the phone small and lint warns `small-screenshot`.
- The `templates` with an app slide take an optional screenshot slide before it; `how-to` takes one for a step.
