import type { Slide } from "./schema.js";

type Kind = Slide["kind"];

/** One step of a template: which slide kinds fit, and how many of them. */
export interface TemplateSlot {
  kinds: Kind[];
  label: string;
  /** What to write here. */
  hint: string;
  min: number;
  max: number;
}

export interface Template {
  id: string;
  name: string;
  description: string;
  /** When this shape works best. */
  when: string;
  slots: TemplateSlot[];
  /** A filled-in example, for the preview and for the agent to see the shape. */
  example: (app: string) => Slide[];
}

const cover = (hint: string): TemplateSlot => ({ kinds: ["cover"], label: "hook", hint, min: 1, max: 1 });
const appEnd: TemplateSlot[] = [
  { kinds: ["bridge"], label: "bridge", hint: "One line that turns to the app, only if it follows from the slides before.", min: 0, max: 1 },
  { kinds: ["app"], label: "app", hint: "The app's name and what it does for this; a short call to action in the body.", min: 0, max: 1 },
];

export const TEMPLATES: Template[] = [
  {
    id: "tips",
    name: "Tips",
    description: "A hook that promises a number of tips, one tip per slide, then the app.",
    when: "Teaching something useful. The easiest shape to save and share.",
    slots: [cover("Promise a number and a result: '5 small habits that fixed my *sleep*'."), { kinds: ["tip"], label: "tips", hint: "One tip each: the tip as the title, why or how in the body.", min: 3, max: 7 }, ...appEnd],
    example: (app) => [
      { kind: "cover", title: "3 tiny habits that fixed my *sleep*" },
      { kind: "tip", title: "Same wake-up time, *every* day", body: "Even on weekends. Your body clock loves boring." },
      { kind: "tip", title: "No screens *30 minutes* before bed", body: "Put the phone in another room. Really." },
      { kind: "tip", title: "Write tomorrow's list *before* bed", body: "Your brain stops rehearsing it at 2am." },
      { kind: "bridge", title: "I keep all of it in *one place*" },
      { kind: "app", title: `*${app}* reminds me every night`, body: "Free on the App Store." },
    ],
  },
  {
    id: "mistakes",
    name: "Mistakes",
    description: "Things people get wrong, each with the fix, then the app.",
    when: "Your audience already tries to do the thing and it does not work for them. Strong hooks, lots of comments.",
    slots: [
      cover("Call out the mistakes: '4 sleep mistakes you make *every night*'."),
      { kinds: ["tip"], label: "mistakes", hint: "The mistake as the title, the fix in the body.", min: 3, max: 5 },
      ...appEnd,
    ],
    example: (app) => [
      { kind: "cover", title: "3 sleep mistakes you make *every night*" },
      { kind: "tip", title: "Scrolling *in bed*", body: "Your brain reads it as daytime. Leave the phone outside the room." },
      { kind: "tip", title: "Sleeping in on *weekends*", body: "It is jet lag you give yourself every Monday." },
      { kind: "tip", title: "Coffee *after 2pm*", body: "Half of it is still in you at midnight." },
      { kind: "bridge", title: "Fixing them is easier with a *nudge*" },
      { kind: "app", title: `That's what *${app}* is for`, body: "Free on the App Store." },
    ],
  },
  {
    id: "story",
    name: "Story",
    description: "A personal story: the problem, what did not work, what did, then the app.",
    when: "Founder or user stories. Feels like a person, not an ad. Works best with real photos.",
    slots: [
      cover("A personal, specific opening: 'I slept 5 hours a night for *two years*'."),
      { kinds: ["text", "quote"], label: "problem", hint: "What it was like. Concrete details, first person.", min: 1, max: 2 },
      { kinds: ["list", "text"], label: "what I tried", hint: "What did not work; a list is fine.", min: 1, max: 2 },
      { kinds: ["text", "tip"], label: "what worked", hint: "The turn: what finally worked and why.", min: 1, max: 2 },
      ...appEnd,
    ],
    example: (app) => [
      { kind: "cover", title: "I slept 5 hours a night for *two years*" },
      { kind: "text", body: "Every morning felt like *jet lag*. Three alarms, two coffees, no focus by noon." },
      { kind: "list", title: "What I tried first", items: ["Melatonin", "Blackout curtains", "Going to bed at 9 (lol)"] },
      { kind: "text", body: "What worked was *boring*: same bedtime, phone out of the room, every single night." },
      { kind: "app", title: `I tracked it with *${app}*`, body: "Free on the App Store." },
    ],
  },
  {
    id: "before-after",
    name: "Before / after",
    description: "How it was, how it is now, and what changed in between.",
    when: "A clear change you can show: a routine, a result, a screen. Good with two contrasting photos.",
    slots: [
      cover("The change in one line: 'My nights, *before and after* 30 days'."),
      { kinds: ["text", "tip"], label: "before", hint: "Start with *Before:* and the honest picture.", min: 1, max: 1 },
      { kinds: ["text", "tip"], label: "after", hint: "Start with *After:* and the same details, changed.", min: 1, max: 1 },
      { kinds: ["list"], label: "what changed", hint: "The 3–5 things that made the difference.", min: 1, max: 1 },
      ...appEnd,
    ],
    example: (app) => [
      { kind: "cover", title: "My nights, *before and after* 30 days" },
      { kind: "text", body: "*Before:* in bed at 1am, awake at 3, asleep again at 5." },
      { kind: "text", body: "*After:* in bed at 11, asleep by 11:20, up at 7 without an alarm." },
      { kind: "list", title: "What changed", items: ["Same bedtime, every night", "Phone charging in the kitchen", "No coffee after 2pm"] },
      { kind: "app", title: `*${app}* kept me on track`, body: "Free on the App Store." },
    ],
  },
  {
    id: "ranking",
    name: "Ranking",
    description: "Options ranked, counting down to the best one.",
    when: "Comparisons and opinions. People comment to argue with the order, which helps reach.",
    slots: [
      cover("What is ranked and in which direction: 'Bedtime habits, ranked from *worst to best*'."),
      { kinds: ["tip"], label: "ranked items", hint: "One item each, counting down with `number` (5, 4, 3…); one line why.", min: 3, max: 10 },
      ...appEnd,
    ],
    example: (app) => [
      { kind: "cover", title: "Bedtime habits, ranked from *worst to best*" },
      { kind: "tip", number: 4, title: "Scrolling until you *pass out*", body: "The fastest way to wake up tired." },
      { kind: "tip", number: 3, title: "*One more* episode", body: "It is never one." },
      { kind: "tip", number: 2, title: "Reading a *paper* book", body: "Ten pages and you are gone." },
      { kind: "tip", number: 1, title: "Same time, *every night*", body: "Boring wins. Nothing beats it." },
      { kind: "app", title: `*${app}* makes #1 easy`, body: "Free on the App Store." },
    ],
  },
  {
    id: "quotes",
    name: "Quotes",
    description: "Lines worth saving, one per slide, then the app.",
    when: "Motivation and mindset content. Only real quotes: the user's own words, or a person who really said it.",
    slots: [
      cover("Why these lines matter: 'Things my sleep coach said that *stuck*'."),
      { kinds: ["quote"], label: "quotes", hint: "The quote as the title, who said it as author. Never invent a quote or put words in a real person's mouth.", min: 3, max: 6 },
      ...appEnd,
    ],
    example: (app) => [
      { kind: "cover", title: "Things my sleep coach said that *stuck*" },
      { kind: "quote", title: "Your bed is for sleep. *Not* for worrying.", author: "my sleep coach" },
      { kind: "quote", title: "You can't catch up on sleep *on Sunday*.", author: "my sleep coach" },
      { kind: "quote", title: "Tired is a *schedule* problem first.", author: "my sleep coach" },
      { kind: "app", title: `Now I follow it with *${app}*`, body: "Free on the App Store." },
    ],
  },
  {
    id: "checklist",
    name: "Checklist",
    description: "A short checklist people save and come back to.",
    when: "Routines and step-by-step things. High saves.",
    slots: [
      cover("Tell people to save it: 'Save this *bedtime checklist*'."),
      { kinds: ["list"], label: "checklists", hint: "One group per slide (e.g. '1 hour before', 'In bed'), 3–5 short items.", min: 1, max: 4 },
      ...appEnd,
    ],
    example: (app) => [
      { kind: "cover", title: "Save this *bedtime checklist*" },
      { kind: "list", title: "1 hour before", items: ["Lights down", "Last coffee was before 2pm", "Tomorrow's list written"] },
      { kind: "list", title: "In bed", items: ["Phone in *another* room", "Same playlist", "Same time as yesterday"] },
      { kind: "app", title: `*${app}* ticks it off with me`, body: "Free on the App Store." },
    ],
  },
];

export function getTemplate(id: string): Template | undefined {
  return TEMPLATES.find((t) => t.id === id);
}

/** The shape in one line, e.g. "cover (hook) → tip ×3–7 → bridge? → app?". */
export function shapeText(t: Template): string {
  return t.slots
    .map((s) => {
      const k = s.kinds.join("/");
      const n = s.min === 1 && s.max === 1 ? "" : s.min === 0 && s.max === 1 ? "?" : ` ×${s.min}${s.max > s.min ? `–${s.max}` : ""}`;
      return `${k}${n} (${s.label})`;
    })
    .join(" → ");
}

/** Which slot each slide fills when the kinds follow the template in order; null when they do not. */
export function assignSlots(t: Template, kinds: Kind[]): number[] | null {
  const out: number[] = [];
  const go = (slot: number, i: number): boolean => {
    if (slot === t.slots.length) return i === kinds.length;
    const s = t.slots[slot]!;
    let n = 0;
    while (n < s.max && i + n < kinds.length && s.kinds.includes(kinds[i + n]!)) n++;
    // Take fewer first, so a later slot that also fits gets its slides.
    for (let m = s.min; m <= n; m++) {
      out.length = i;
      for (let j = 0; j < m; j++) out.push(slot);
      if (go(slot + 1, i + m)) return true;
    }
    return false;
  };
  return go(0, 0) ? out : null;
}

/** Whether a deck's slide kinds follow the template, in order. */
export function followsTemplate(t: Template, kinds: Kind[]): boolean {
  return assignSlots(t, kinds) !== null;
}

/** What the agent gets from templates_list. */
export function templateGuide(t: Template) {
  return {
    id: t.id,
    name: t.name,
    description: t.description,
    when: t.when,
    shape: shapeText(t),
    slots: t.slots.map((s) => ({ kinds: s.kinds, label: s.label, count: s.min === s.max ? s.min : `${s.min}–${s.max}`, hint: s.hint })),
  };
}
