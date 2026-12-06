import { createHash } from "node:crypto";
import { join } from "node:path";
import { DateTime, IANAZone } from "luxon";
import { DAYS, type Channel, type Schedule } from "./schema.js";
import { listDecks, readJson, UserError, writeAtomic, type Workspace } from "./workspace.js";

export interface Slot {
  channel: string;
  /** Post time, ISO with the channel's offset. */
  at: string;
  /** When the deck for it should be ready. */
  prepare_at: string;
  deck?: string;
  note?: string;
}

/** A repeatable 0–1 number for a key, so the same day always gets the same random time. */
function seeded(key: string): number {
  return createHash("sha256").update(key).digest().readUInt32BE(0) / 0xffffffff;
}

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  return h * 60 + m;
};

export function checkTimezone(tz: string): string {
  if (!IANAZone.isValidZone(tz)) throw new UserError(`unknown time zone "${tz}"; use a name like Europe/Istanbul or America/New_York`);
  return tz;
}

/** Local times (minutes after midnight) for one day. */
function dayTimes(s: Schedule, key: string): { times: number[]; note?: string } {
  if (s.mode === "fixed") {
    if (!s.times.length) throw new UserError("fixed schedules need times");
    return { times: [...new Set(s.times.map(minutes))].sort((a, b) => a - b) };
  }
  let start = minutes(s.window.start);
  let end = minutes(s.window.end);
  if (end <= start) end += 24 * 60; // a window past midnight, e.g. 22:00–01:00
  const span = end - start;
  const need = (s.per_day - 1) * s.min_gap;
  if (need > span) {
    // Cannot keep the gap: spread evenly and say so.
    const step = s.per_day > 1 ? span / (s.per_day - 1) : 0;
    return { times: Array.from({ length: s.per_day }, (_, i) => Math.round(start + i * step)), note: `window too short for ${s.per_day} posts ${s.min_gap} min apart; spread evenly` };
  }
  // Spread the free minutes randomly between the posts, keeping the minimum gap.
  const free = span - need;
  const cuts = Array.from({ length: s.per_day }, (_, i) => seeded(`${key}:${i}`) * free).sort((a, b) => a - b);
  return { times: cuts.map((c, i) => Math.round(start + c + i * s.min_gap)) };
}

function prepareAt(at: DateTime, s: Schedule): DateTime {
  if (s.prepare === "at_post_time") return at;
  if (s.prepare === "day_before") return at.minus({ days: 1 });
  return at.minus({ hours: s.prepare.hours_before });
}

export function planSlots(ch: Channel, from: Date, days: number): Slot[] {
  const s = ch.schedule;
  const tz = checkTimezone(s.timezone);
  if (days < 1 || days > 62) throw new UserError("plan between 1 and 62 days");
  const start = DateTime.fromJSDate(from, { zone: tz }).startOf("day");
  const slots: Slot[] = [];
  for (let d = 0; d < days; d++) {
    const day = start.plus({ days: d });
    const weekday = DAYS[day.weekday % 7]!;
    if (!s.days.includes(weekday)) continue;
    const { times, note } = dayTimes(s, `${ch.id}:${day.toISODate()}`);
    for (const t of times) {
      let at = day.plus({ minutes: t });
      // Luxon moves a time that does not exist (spring-forward gap) forward; keep it, but say so.
      const wanted = `${String(Math.floor((t % 1440) / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
      const dst = t < 1440 && at.toFormat("HH:mm") !== wanted ? `${wanted} does not exist that day (clocks change); moved to ${at.toFormat("HH:mm")}` : undefined;
      at = at.set({ second: 0, millisecond: 0 });
      if (at.toMillis() <= from.getTime()) continue;
      slots.push({ channel: ch.id, at: at.toISO({ suppressMilliseconds: true })!, prepare_at: prepareAt(at, s).toISO({ suppressMilliseconds: true })!, ...(note || dst ? { note: [note, dst].filter(Boolean).join("; ") } : {}) });
    }
  }
  return slots;
}

interface PlanState {
  slots: Slot[];
}

const planFile = (ws: Workspace) => join(ws.state, "plan.json");

export function readPlan(ws: Workspace): Slot[] {
  return readJson<PlanState>(planFile(ws), { slots: [] }).slots;
}

/** Adds new slots to the saved plan; slots already there keep their deck. Past slots without a deck are dropped. */
export function savePlan(ws: Workspace, fresh: Slot[], now = new Date()): Slot[] {
  const old = readPlan(ws);
  const key = (s: Slot) => `${s.channel}|${s.at}`;
  const byKey = new Map(old.map((s) => [key(s), s]));
  for (const s of fresh) if (!byKey.has(key(s))) byKey.set(key(s), s);
  const decks = new Map(listDecks(ws).map((d) => [d.id, d.deck]));
  const kept = [...byKey.values()].filter((s) => {
    if (s.deck && !decks.has(s.deck)) delete s.deck; // the deck was deleted: the slot is free again
    return s.deck || Date.parse(s.at) > now.getTime();
  });
  kept.sort((a, b) => a.at.localeCompare(b.at));
  writeAtomic(planFile(ws), JSON.stringify({ slots: kept }, null, 2));
  return kept;
}

/** Slots that need a deck now. */
export function dueSlots(ws: Workspace, now = new Date()): Slot[] {
  return readPlan(ws).filter((s) => !s.deck && Date.parse(s.prepare_at) <= now.getTime() && Date.parse(s.at) > now.getTime());
}

export function assignSlot(ws: Workspace, channel: string, at: string, deck: string): Slot {
  const slots = readPlan(ws);
  const slot = slots.find((s) => s.channel === channel && s.at === at);
  if (!slot) throw new UserError(`no slot for ${channel} at ${at}; run plan first`);
  if (slot.deck && slot.deck !== deck) throw new UserError(`slot ${at} already has deck ${slot.deck}`);
  const other = slots.find((s) => s.deck === deck && s !== slot);
  if (other) throw new UserError(`deck ${deck} is already in the slot at ${other.at}`);
  slot.deck = deck;
  writeAtomic(planFile(ws), JSON.stringify({ slots }, null, 2));
  return slot;
}
