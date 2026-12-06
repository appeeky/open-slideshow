// The library Appeeky Spec (and anyone) can use: open-slideshow does not depend on Spec.
export * from "./schema.js";
export { THEMES, getTheme } from "./themes.js";
export { openWorkspace, initWorkspace, loadDeck, saveDeck, listDecks } from "./workspace.js";
export { brandContext } from "./brand.js";
export { newDeck, updateDeck, renderDeckById } from "./decks.js";
export { lintDeck } from "./lint.js";
export { themeGallery, templateGallery } from "./gallery.js";
export { TEMPLATES, getTemplate, followsTemplate } from "./templates.js";
export { publishDeck } from "./publish.js";
export { planSlots, dueSlots } from "./schedule.js";
export { createServer } from "./mcp.js";
export { SKILL } from "./skill.js";
