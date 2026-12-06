import { z } from "zod";

/** Deck, channel and slide ids: lowercase slugs, so they are safe as folder names on every OS. */
export const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const idSchema = z
  .string()
  .regex(ID_PATTERN, "use lowercase letters, digits and dashes (max 64), starting with a letter or digit")
  .refine((s) => !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(s), "that name is reserved on Windows");

export const SIZES = {
  "4:5": { width: 1080, height: 1350 },
  "1:1": { width: 1080, height: 1080 },
  "9:16": { width: 1080, height: 1920 },
} as const;
export const sizeSchema = z.enum(["4:5", "1:1", "9:16"]);
export type SizeId = z.infer<typeof sizeSchema>;

export const textStyleSchema = z.enum(["outline", "shadow", "plain", "box"]);
export type TextStyle = z.infer<typeof textStyleSchema>;

export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "use a 6-digit hex colour like #1a2b3c");
export const colorsSchema = z
  .object({ bg: hexColor, fg: hexColor, accent: hexColor, muted: hexColor.optional(), card: hexColor.optional() })
  .strict();
export type Colors = z.infer<typeof colorsSchema>;

/** `screenshot` shows a screenshot of the app (its image) inside a phone, with an optional title above. */
export const slideKindSchema = z.enum(["cover", "tip", "list", "quote", "bridge", "app", "text", "screenshot"]);
export type SlideKind = z.infer<typeof slideKindSchema>;

export const slideSchema = z
  .object({
    kind: slideKindSchema,
    title: z.string().max(400).optional(),
    body: z.string().max(1200).optional(),
    items: z.array(z.string().min(1).max(200)).max(8).optional(),
    list_style: z.enum(["bullet", "check", "number"]).optional(),
    number: z.number().int().min(0).max(99).optional(),
    image: z.string().min(1).max(300).optional(),
    focus: z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100) }).strict().optional(),
    author: z.string().max(120).optional(),
    text_style: textStyleSchema.optional(),
    text_position: z.number().min(0).max(100).optional(),
  })
  .strict();
export type Slide = z.infer<typeof slideSchema>;

export const hashtagSchema = z
  .string()
  .regex(/^#?[\p{L}\p{N}_]{1,100}$/u, "a hashtag is letters, digits or _ (no spaces)")
  .transform((h) => h.replace(/^#/, ""));

export const tiktokOptionsSchema = z
  .object({
    privacy: z.enum(["public", "friends", "followers", "only_me"]).optional(),
    disclosure: z.enum(["none", "own_brand", "paid_partnership"]).optional(),
    inbox_draft: z.boolean().optional(),
    auto_music: z.boolean().optional(),
    comments: z.boolean().optional(),
    cover_index: z.number().int().min(0).max(34).optional(),
  })
  .strict();
export type TikTokOptions = z.infer<typeof tiktokOptionsSchema>;

export const publishRecordSchema = z
  .object({
    provider: z.enum(["export", "appeeky", "postiz", "spec-draft"]),
    at: z.string(),
    render_hash: z.string(),
    post_id: z.string().optional(),
    draft_file: z.string().optional(),
    scheduled_for: z.string().optional(),
    /** Uploads done so far, by render file name, so a retry after a failure goes on where it stopped. */
    media: z.record(z.string()).optional(),
  })
  .strict();

/** How a published post did, from Appeeky, a Spec repo or typed in by hand. */
export const resultSchema = z
  .object({
    at: z.string(),
    source: z.enum(["appeeky", "spec", "manual"]),
    platform: z.string().max(40).optional(),
    views: z.number().int().min(0).optional(),
    likes: z.number().int().min(0).optional(),
    comments: z.number().int().min(0).optional(),
    shares: z.number().int().min(0).optional(),
    saves: z.number().int().min(0).optional(),
    reach: z.number().int().min(0).optional(),
  })
  .strict();
export type Result = z.infer<typeof resultSchema>;

export const seriesSchema = z
  .object({
    id: idSchema,
    part: z.number().int().min(1).max(99),
    of: z.number().int().min(1).max(99).optional(),
    /** The label on the cover, e.g. "Bölüm {part}"; {part} and {of} are filled in. Default "Part {part}". */
    label: z.string().min(1).max(40).optional(),
  })
  .strict();
export type Series = z.infer<typeof seriesSchema>;

export const deckSchema = z
  .object({
    version: z.literal(1).default(1),
    id: idSchema,
    channel: idSchema.optional(),
    language: z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/, "use a language code like en or pt-BR").default("en"),
    size: sizeSchema.default("4:5"),
    theme: z.string().min(1).max(64).default("tiktok-classic"),
    /** Brand colours instead of the theme's own. */
    colors: colorsSchema.optional(),
    full_cover: z.boolean().default(true),
    text_style: textStyleSchema.optional(),
    show_handle: z.boolean().default(false),
    slides: z.array(slideSchema).min(1).max(35),
    caption: z.string().max(4000).default(""),
    hashtags: z.array(hashtagSchema).max(30).default([]),
    accounts: z.array(z.string().min(1)).default([]),
    when: z.string().optional(),
    tiktok: tiktokOptionsSchema.optional(),
    topic: z.string().max(200).optional(),
    /** The shape the deck follows (templates_list), checked by lint. */
    template: idSchema.optional(),
    status: z.enum(["draft", "rendered", "published"]).default("draft"),
    published: z.array(publishRecordSchema).default([]),
    /** How the post did, newest last (results_sync or results_record). */
    results: z.array(resultSchema).default([]),
    /** A hook test: decks with the same experiment differ only in the cover; variant is a, b, c… */
    experiment: idSchema.optional(),
    variant: z.string().regex(/^[a-e]$/, "a variant is one letter, a to e").optional(),
    /** One part of a series of linked decks. */
    series: seriesSchema.optional(),
    /** The deck this one translates (deck_translate). */
    translation_of: idSchema.optional(),
    /** The deck this one posts again with a new hook (deck_repost). */
    repost_of: idSchema.optional(),
    /** The idea from the idea queue this deck was made from. */
    idea: z.string().max(64).optional(),
  })
  .strict();
export type Deck = z.infer<typeof deckSchema>;
export type DeckInput = z.input<typeof deckSchema>;

const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "use 24-hour HH:MM");
export const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

export const scheduleSchema = z
  .object({
    mode: z.enum(["window", "fixed"]).default("window"),
    days: z.array(z.enum(DAYS)).default([...DAYS]),
    per_day: z.number().int().min(1).max(12).default(1),
    window: z.object({ start: timeOfDay, end: timeOfDay }).strict().default({ start: "17:00", end: "21:00" }),
    times: z.array(timeOfDay).default([]),
    timezone: z.string().default("UTC"),
    prepare: z
      .union([z.literal("day_before"), z.literal("at_post_time"), z.object({ hours_before: z.number().min(0).max(168) }).strict()])
      .default("day_before"),
    min_gap: z.number().int().min(0).max(24 * 60).default(45),
  })
  .strict();
export type Schedule = z.infer<typeof scheduleSchema>;

export const channelSchema = z
  .object({
    version: z.literal(1).default(1),
    id: idSchema,
    name: z.string().min(1).max(120),
    enabled: z.boolean().default(false),
    accounts: z.array(z.string().min(1)).default([]),
    schedule: scheduleSchema.default({}),
    content: z
      .object({
        audience: z.array(z.string().min(1).max(80)).default([]),
        language: z.string().default("en"),
        slide_count: z.number().int().min(2).max(20).default(6),
        full_cover: z.boolean().default(true),
        bridge: z.boolean().default(false),
        brand: z.boolean().default(true),
        topics: z.array(z.string().min(1).max(200)).default([]),
        /** Templates to rotate through for this channel's posts; empty means any. */
        templates: z.array(z.string().min(1).max(64)).default([]),
        never: z.array(z.string().min(1).max(200)).default([]),
        notes: z.string().max(2000).default(""),
      })
      .strict()
      .default({}),
    design: z
      .object({ size: sizeSchema.default("4:5"), theme: z.string().default("tiktok-classic"), colors: colorsSchema.optional() })
      .strict()
      .default({}),
    hashtags: z.array(hashtagSchema).max(30).default([]),
    tiktok: tiktokOptionsSchema.optional(),
  })
  .strict();
export type Channel = z.infer<typeof channelSchema>;

export const brandSchema = z
  .object({
    name: z.string().min(1).max(120).optional(),
    handle: z.string().max(60).optional(),
    one_liner: z.string().max(300).optional(),
    audience: z.string().max(600).optional(),
    tone: z.array(z.string().min(1).max(60)).max(10).default([]),
    voice_examples: z.array(z.string().min(1).max(300)).max(10).default([]),
    words_to_use: z.array(z.string().min(1).max(60)).max(40).default([]),
    words_to_avoid: z.array(z.string().min(1).max(60)).max(40).default([]),
    claims_allowed: z.array(z.string().min(1).max(200)).max(20).default([]),
    claims_never: z.array(z.string().min(1).max(200)).max(20).default([]),
    cta: z.string().max(200).optional(),
    colors: colorsSchema.optional(),
    icon: z.string().max(300).optional(),
    notes: z.string().max(4000).optional(),
  })
  .strict();
export type Brand = z.infer<typeof brandSchema>;

export const settingsSchema = z
  .object({
    version: z.literal(1).default(1),
    app: z
      .object({
        name: z.string().min(1).max(120).optional(),
        app_store_id: z.string().regex(/^\d{5,12}$/, "the numeric App Store id").optional(),
        play_package: z.string().regex(/^[a-zA-Z][\w]*(\.[a-zA-Z][\w]*)+$/, "a package name like com.example.app").optional(),
        country: z.string().regex(/^[a-z]{2}$/).default("us"),
      })
      .strict()
      .default({}),
    brand: brandSchema.default({}),
    defaults: z
      .object({ size: sizeSchema.default("4:5"), theme: z.string().default("tiktok-classic"), language: z.string().default("en") })
      .strict()
      .default({}),
    banned_phrases: z.object({ add: z.array(z.string()).default([]), remove: z.array(z.string()).default([]) }).strict().default({}),
    /** Turn the built-in banned-phrase warning into an error. */
    strict_phrases: z.boolean().default(false),
  })
  .strict();
export type Settings = z.infer<typeof settingsSchema>;
