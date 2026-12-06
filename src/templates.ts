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
  /** Hook patterns that fit this shape; fill them with the app's own topic, never copy them as they are. */
  hooks: string[];
  slots: TemplateSlot[];
  /** A filled-in example, for the preview and for the agent to see the shape. */
  example: (app: string) => Slide[];
}

const cover = (hint: string): TemplateSlot => ({ kinds: ["cover"], label: "hook", hint, min: 1, max: 1 });
const appEnd: TemplateSlot[] = [
  { kinds: ["bridge"], label: "bridge", hint: "One line that turns to the app, only if it follows from the slides before.", min: 0, max: 1 },
  { kinds: ["screenshot"], label: "screen", hint: "The app screen that does this, in a phone (app_screenshots finds them), with one line above it.", min: 0, max: 2 },
  { kinds: ["app"], label: "app", hint: "The app's name and what it does for this; a short call to action in the body.", min: 0, max: 1 },
];

export const TEMPLATES: Template[] = [
  {
    id: "tips",
    name: "Tips",
    description: "A hook that promises a number of tips, one tip per slide, then the app.",
    when: "Teaching something useful. The easiest shape to save and share.",
    hooks: ["{n} small {things} that fixed my {problem}", "Save this if you {struggle with X}", "{n} {topic} tips nobody tells beginners"],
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
    hooks: ["{n} {topic} mistakes you make every {day}", "Stop doing this if you want {result}", "I did this wrong for {time}"],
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
    hooks: ["I {did X} for {time}. Here's what happened", "How I went from {before} to {after}", "Nobody warned me about {thing}"],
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
    hooks: ["My {thing}, before and after {time}", "{time} of {habit}: the honest result", "What changed when I stopped {X}"],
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
    hooks: ["{topic}, ranked from worst to best", "Every {thing} I tried, ranked", "Ranking {n} {things} so you don't have to"],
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
    hooks: ["Things {person} said that stuck", "{n} lines I reread when {situation}", "Advice I wish I heard at {age}"],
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
    hooks: ["Save this {topic} checklist", "Your {time} {routine} in {n} steps", "Do these before {moment}"],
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
  {
    id: "myth-fact",
    name: "Myth vs fact",
    description: "Common beliefs, each followed by what is true, then the app.",
    when: "A topic full of half-truths (sleep, money, fitness, studying). People share to correct friends.",
    hooks: ["{n} {topic} myths you still believe", "Things everyone gets wrong about {topic}", "Myth: {belief}. Fact: (swipe)"],
    slots: [
      cover("Promise to correct something: '4 sleep *myths* you still believe'."),
      { kinds: ["tip", "text"], label: "myth and fact", hint: "*Myth:* the belief as the title, *Fact:* what is true in the body. Only facts you can stand behind.", min: 3, max: 6 },
      ...appEnd,
    ],
    example: (app) => [
      { kind: "cover", title: "3 sleep *myths* you still believe" },
      { kind: "tip", title: "*Myth:* you can catch up on weekends", body: "*Fact:* sleeping in shifts your body clock and Monday feels like jet lag." },
      { kind: "tip", title: "*Myth:* a nightcap helps you sleep", body: "*Fact:* you fall asleep faster but wake up more in the second half of the night." },
      { kind: "tip", title: "*Myth:* 5 hours is enough for some people", body: "*Fact:* almost everyone needs 7 or more." },
      { kind: "app", title: `*${app}* keeps the facts simple`, body: "Free on the App Store." },
    ],
  },
  {
    id: "instead",
    name: "This instead of that",
    description: "Swaps: what people do, and the better thing to do instead.",
    when: "Practical, quick wins. Each slide is a small decision people can copy today.",
    hooks: ["Do this instead of {habit}", "{n} swaps that fixed my {problem}", "Stop {X}, try {Y}"],
    slots: [
      cover("Promise the swaps: '5 swaps that fixed my *evenings*'."),
      { kinds: ["tip"], label: "swaps", hint: "*Instead of* the habit as the title, *try* the better one in the body.", min: 3, max: 6 },
      ...appEnd,
    ],
    example: (app) => [
      { kind: "cover", title: "3 swaps that fixed my *evenings*" },
      { kind: "tip", title: "Instead of *scrolling in bed*", body: "Try 10 pages of a paper book." },
      { kind: "tip", title: "Instead of *coffee at 4pm*", body: "Try a 10-minute walk outside." },
      { kind: "tip", title: "Instead of *one more episode*", body: "Try the same bedtime as yesterday." },
      { kind: "app", title: `*${app}* reminds me which swap is next`, body: "Free on the App Store." },
    ],
  },
  {
    id: "wish-i-knew",
    name: "Things I wish I knew",
    description: "Lessons learned the hard way, one per slide, in the first person.",
    when: "Beginners in a topic follow people a few steps ahead. Feels personal and honest.",
    hooks: ["Things I wish I knew before {starting X}", "{n} lessons from {time} of {thing}", "What {time} of {thing} taught me"],
    slots: [
      cover("Personal and specific: 'What 2 years of *bad sleep* taught me'."),
      { kinds: ["tip", "text"], label: "lessons", hint: "One lesson each, in the first person, with the detail that makes it real.", min: 3, max: 7 },
      ...appEnd,
    ],
    example: (app) => [
      { kind: "cover", title: "What 2 years of *bad sleep* taught me" },
      { kind: "tip", title: "Tired is a *schedule* problem first", body: "My bedtime moved by 2 hours every weekend." },
      { kind: "tip", title: "The phone *has* to leave the room", body: "Willpower at midnight is not a plan." },
      { kind: "tip", title: "Boring routines *work*", body: "Same time, same playlist, same lamp." },
      { kind: "app", title: `I keep the routine in *${app}*`, body: "Free on the App Store." },
    ],
  },
  {
    id: "how-to",
    name: "How to, step by step",
    description: "A goal and the numbered steps to reach it, then the app.",
    when: "Something people want to do and do not know how. Highly saved; steps must be concrete.",
    hooks: ["How to {result} in {n} steps", "The {n}-step {routine} I use every {day}", "{result} without {pain}: step by step"],
    slots: [
      cover("The result and the number of steps: 'Fall asleep in 10 minutes: *4 steps*'."),
      { kinds: ["tip"], label: "steps", hint: "One step each, in order, as an action: the step as the title, how in the body.", min: 3, max: 7 },
      { kinds: ["screenshot"], label: "screen", hint: "Optional: the app screen for a step.", min: 0, max: 1 },
      ...appEnd,
    ],
    example: (app) => [
      { kind: "cover", title: "Fall asleep in 10 minutes: *4 steps*" },
      { kind: "tip", title: "Dim *every* light at 10pm", body: "Your brain reads light as daytime." },
      { kind: "tip", title: "Write down tomorrow's *3 tasks*", body: "So you stop rehearsing them in bed." },
      { kind: "tip", title: "Breathe *4 in, 6 out*", body: "Five rounds. Slower than feels normal." },
      { kind: "tip", title: "Same sound, *every night*", body: "Your body learns it means sleep." },
      { kind: "app", title: `*${app}* plays the same sound for you`, body: "Free on the App Store." },
    ],
  },
  {
    id: "comparison",
    name: "Comparison",
    description: "Two or more options side by side on the things that matter, and which one wins for whom.",
    when: "People choosing between things. Fair comparisons get saves; never compare against a named competitor's app.",
    hooks: ["{A} vs {B}: which one actually {result}", "I tried {A} and {B} for {time}", "{A} or {B}? Depends on this"],
    slots: [
      cover("The two options and the question: '*Rain* or *brown noise* for sleep?'."),
      { kinds: ["list", "tip"], label: "points", hint: "One thing compared per slide, or a list per option. Fair and specific.", min: 2, max: 5 },
      { kinds: ["text", "tip"], label: "verdict", hint: "Who should pick which, in one or two lines.", min: 1, max: 1 },
      ...appEnd,
    ],
    example: (app) => [
      { kind: "cover", title: "*Rain* or *brown noise* for sleep?" },
      { kind: "list", title: "Rain", items: ["Changes all the time", "Good for busy minds", "Can wake light sleepers"] },
      { kind: "list", title: "Brown noise", items: ["Steady and deep", "Covers street noise", "Some find it dull"] },
      { kind: "text", body: "Light sleeper in a city? *Brown noise*. Racing thoughts? *Rain*." },
      { kind: "app", title: `*${app}* has both, mixed how you like`, body: "Free on the App Store." },
    ],
  },
  {
    id: "pov",
    name: "POV",
    description: "A relatable moment in the second person, slide by slide, ending on the fix.",
    when: "Emotional, relatable situations your audience lives through. Comments tag friends.",
    hooks: ["POV: it's {time} and you {situation}", "POV: you finally {result}", "When you {relatable moment}"],
    slots: [
      cover("A moment people recognise: 'POV: it's *3am* and you're still awake'."),
      { kinds: ["text"], label: "moments", hint: "What happens next, one short beat per slide, in 'you'. Real details.", min: 2, max: 5 },
      { kinds: ["text", "tip"], label: "the fix", hint: "The turn: what finally helps.", min: 1, max: 1 },
      ...appEnd,
    ],
    example: (app) => [
      { kind: "cover", title: "POV: it's *3am* and you're still awake" },
      { kind: "text", body: "You check the time. *3:07*. You do the math on how much sleep is left." },
      { kind: "text", body: "You replay a conversation from *2019*." },
      { kind: "text", body: "What finally helped: the *same* sound every night, so your body knows what's next." },
      { kind: "app", title: `That's why I made *${app}*`, body: "Free on the App Store." },
    ],
  },
  {
    id: "hot-takes",
    name: "Hot takes",
    description: "Opinions people will argue with, each with one line of why.",
    when: "An audience that likes to debate. Drives comments; keep it honest, never mean.",
    hooks: ["{topic} opinions that get me in trouble", "Unpopular opinion: {take}", "{n} {topic} takes I'll defend"],
    slots: [
      cover("Promise opinions: 'Sleep opinions that get me *in trouble*'."),
      { kinds: ["tip", "text", "quote"], label: "takes", hint: "One opinion each as the title, one line of why. Things you really think.", min: 3, max: 6 },
      ...appEnd,
    ],
    example: (app) => [
      { kind: "cover", title: "Sleep opinions that get me *in trouble*" },
      { kind: "tip", title: "Naps are *overrated*", body: "Most of us need a bedtime, not a nap." },
      { kind: "tip", title: "Your bed is *not* an office", body: "Laptop in bed means brain on at night." },
      { kind: "tip", title: "Weekends *don't* count", body: "Sleeping in is a jet lag you choose." },
      { kind: "app", title: `*${app}* agrees with all three`, body: "Free on the App Store." },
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
    hooks: t.hooks,
    shape: shapeText(t),
    slots: t.slots.map((s) => ({ kinds: s.kinds, label: s.label, count: s.min === s.max ? s.min : `${s.min}–${s.max}`, hint: s.hint })),
  };
}
