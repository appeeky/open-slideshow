import type { Colors, TextStyle } from "./schema.js";

export type FontFamily = "TikTok Sans" | "Inter" | "Anton" | "Instrument Serif";
export type Design = "photo" | "magazine" | "plain";

export interface FontRole {
  family: FontFamily;
  weight: number;
  uppercase?: boolean;
  italic?: boolean;
  /** Extra space between letters, in em. */
  tracking?: number;
}

export interface Theme {
  id: string;
  name: string;
  description: string;
  design: Design;
  colors: Required<Colors>;
  display: FontRole;
  body: FontRole;
  /** How words sit on a photo (photo design only). */
  text_style: TextStyle;
  /** How `*words*` stand out: in the accent colour, on an accent box, or underlined in the accent. */
  accent_style: "color" | "box" | "underline";
  align: "center" | "left";
  /** How dark the photo gets under the words, 0 to 1. */
  scrim: number;
  /** Where the words sit on a photo slide, as % of the height (the middle of the block). */
  cover_position: number;
  tip_position: number;
}

export const THEMES: Theme[] = [
  {
    id: "tiktok-classic",
    name: "TikTok classic",
    description: "A phone photo with white words and a black outline, the way people caption on TikTok.",
    design: "photo",
    colors: { bg: "#111111", fg: "#ffffff", accent: "#ffe14d", muted: "#e6e6e6", card: "#ffffff" },
    display: { family: "TikTok Sans", weight: 800 },
    body: { family: "TikTok Sans", weight: 700 },
    text_style: "outline",
    accent_style: "color",
    align: "center",
    scrim: 0,
    cover_position: 38,
    tip_position: 30,
  },
  {
    id: "soft-shadow",
    name: "Soft shadow",
    description: "Photo with white words on a soft shadow. Quiet, personal, diary-like.",
    design: "photo",
    colors: { bg: "#1a1a1a", fg: "#ffffff", accent: "#ffd4e0", muted: "#f2f2f2", card: "#ffffff" },
    display: { family: "TikTok Sans", weight: 700 },
    body: { family: "TikTok Sans", weight: 500 },
    text_style: "shadow",
    accent_style: "underline",
    align: "center",
    scrim: 0.18,
    cover_position: 45,
    tip_position: 40,
  },
  {
    id: "highlight-box",
    name: "Highlight box",
    description: "Black words on white boxes over the photo, like TikTok's background text.",
    design: "photo",
    colors: { bg: "#111111", fg: "#111111", accent: "#ff3b5c", muted: "#333333", card: "#ffffff" },
    display: { family: "TikTok Sans", weight: 700 },
    body: { family: "TikTok Sans", weight: 600 },
    text_style: "box",
    accent_style: "color",
    align: "center",
    scrim: 0,
    cover_position: 40,
    tip_position: 32,
  },
  {
    id: "bold-poster",
    name: "Bold poster",
    description: "Tall condensed capitals over a darkened photo, with one word on an accent block.",
    design: "photo",
    colors: { bg: "#0d0d0d", fg: "#ffffff", accent: "#ff4d2e", muted: "#d9d9d9", card: "#ffffff" },
    display: { family: "Anton", weight: 400, uppercase: true, tracking: 0.01 },
    body: { family: "Inter", weight: 600 },
    text_style: "plain",
    accent_style: "box",
    align: "left",
    scrim: 0.62,
    cover_position: 68,
    tip_position: 66,
  },
  {
    id: "magazine-cream",
    name: "Magazine cream",
    description: "A cream page: a serif headline on top, the photo below. Calm and editorial.",
    design: "magazine",
    colors: { bg: "#f4eee3", fg: "#1d1b18", accent: "#c2552d", muted: "#6b645a", card: "#ebe3d4" },
    display: { family: "Instrument Serif", weight: 400 },
    body: { family: "Inter", weight: 400 },
    text_style: "plain",
    accent_style: "color",
    align: "left",
    scrim: 0,
    cover_position: 70,
    tip_position: 30,
  },
  {
    id: "editorial-ink",
    name: "Editorial ink",
    description: "Near-black page, warm white serif and a gold accent. Feels premium.",
    design: "magazine",
    colors: { bg: "#121212", fg: "#f5f1ea", accent: "#e8c468", muted: "#a8a39a", card: "#1f1f1f" },
    display: { family: "Instrument Serif", weight: 400 },
    body: { family: "Inter", weight: 400 },
    text_style: "plain",
    accent_style: "color",
    align: "left",
    scrim: 0,
    cover_position: 70,
    tip_position: 30,
  },
  {
    id: "clean-note",
    name: "Clean note",
    description: "No photos: big clean words on white under your name and handle, like a post.",
    design: "plain",
    colors: { bg: "#ffffff", fg: "#0f1419", accent: "#1d9bf0", muted: "#536471", card: "#f7f9f9" },
    display: { family: "Inter", weight: 700 },
    body: { family: "Inter", weight: 400 },
    text_style: "plain",
    accent_style: "color",
    align: "left",
    scrim: 0,
    cover_position: 50,
    tip_position: 50,
  },
  {
    id: "pastel-pop",
    name: "Pastel pop",
    description: "Soft pink page, heavy words and a hot-pink highlight. Playful.",
    design: "magazine",
    colors: { bg: "#ffd6e3", fg: "#2b1b24", accent: "#ff2e7e", muted: "#6e4a5b", card: "#ffffff" },
    display: { family: "TikTok Sans", weight: 800 },
    body: { family: "TikTok Sans", weight: 500 },
    text_style: "plain",
    accent_style: "box",
    align: "left",
    scrim: 0,
    cover_position: 70,
    tip_position: 30,
  },
  {
    id: "navy-study",
    name: "Navy study",
    description: "Deep navy page with a cyan highlight. Reads like good study notes.",
    design: "magazine",
    colors: { bg: "#0e1b3d", fg: "#ffffff", accent: "#5ce1e6", muted: "#aab4d0", card: "#18295a" },
    display: { family: "TikTok Sans", weight: 800 },
    body: { family: "Inter", weight: 400 },
    text_style: "plain",
    accent_style: "box",
    align: "left",
    scrim: 0,
    cover_position: 70,
    tip_position: 30,
  },
  {
    id: "terracotta-warm",
    name: "Terracotta warm",
    description: "Warm clay page with cream words. Food, home and wellness.",
    design: "magazine",
    colors: { bg: "#a3482a", fg: "#fff4e8", accent: "#2a1a12", muted: "#f6d9c4", card: "#8f3d22" },
    display: { family: "TikTok Sans", weight: 800 },
    body: { family: "Inter", weight: 400 },
    text_style: "plain",
    accent_style: "box",
    align: "left",
    scrim: 0,
    cover_position: 70,
    tip_position: 30,
  },
];

export function getTheme(id: string): Theme | undefined {
  return THEMES.find((t) => t.id === id);
}

/** A theme with brand colours laid over it. Text on photos keeps the theme's own colours, so it stays readable. */
export function withColors(theme: Theme, colors: Colors | undefined): Theme {
  if (!colors) return theme;
  if (theme.design === "photo") return { ...theme, colors: { ...theme.colors, accent: colors.accent } };
  return {
    ...theme,
    colors: {
      bg: colors.bg,
      fg: colors.fg,
      accent: colors.accent,
      muted: colors.muted ?? mix(colors.fg, colors.bg, 0.35),
      card: colors.card ?? mix(colors.bg, colors.fg, 0.08),
    },
  };
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
}

/** `a` moved toward `b` by `t`. */
export function mix(a: string, b: string, t: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Black or white, whichever reads better on `bg`. */
export function readableOn(bg: string): string {
  return contrast("#000000", bg) >= contrast("#ffffff", bg) ? "#111111" : "#ffffff";
}
