import { measure } from "./fonts.js";
import type { FontRole } from "./themes.js";

export interface Run {
  text: string;
  accent: boolean;
}
export type Line = Run[];

/** `*word*` marks words for the accent; `\*` is a literal star. Throws on an unclosed star. */
export function parseMarkup(input: string): Run[] {
  const runs: Run[] = [];
  let accent = false;
  let buf = "";
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (ch === "\\" && input[i + 1] === "*") {
      buf += "*";
      i++;
    } else if (ch === "*") {
      if (buf) runs.push({ text: buf, accent });
      buf = "";
      accent = !accent;
    } else buf += ch;
  }
  if (accent) throw new Error(`unclosed * in "${input}"`);
  if (buf) runs.push({ text: buf, accent });
  return runs;
}

export function plainText(input: string): string {
  try {
    return parseMarkup(input)
      .map((r) => r.text)
      .join("");
  } catch {
    return input.replace(/\*/g, "");
  }
}

export function markupError(input: string | undefined): string | null {
  if (!input) return null;
  try {
    parseMarkup(input);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

const CJK = /[぀-ヿ㐀-䶿一-鿿가-힯豈-﫿]/u;

interface Piece {
  runs: Run[];
  /** Whether a space comes before it on the same line. */
  space: boolean;
  newline: boolean;
}

/** Words (or single CJK characters) with their accent runs. */
function pieces(runs: Run[], upper: boolean, locale?: string): Piece[] {
  const out: Piece[] = [];
  let cur: Run[] = [];
  let pendingSpace = false;
  let pendingNewline = false;
  const flush = () => {
    if (cur.length) out.push({ runs: cur, space: pendingSpace, newline: pendingNewline });
    cur = [];
    pendingSpace = false;
    pendingNewline = false;
  };
  // A break with no space: ends the word being built; a space or new line already pending stays.
  const breakHere = () => {
    if (cur.length) flush();
  };
  const push = (ch: string, accent: boolean) => {
    const last = cur[cur.length - 1];
    if (last && last.accent === accent) last.text += ch;
    else cur.push({ text: ch, accent });
  };
  // Japanese breaks between phrases (a word and the particles after it), not between any two
  // characters: the boundaries are found on the whole text, across accent runs.
  const cased = runs.map((r) => (upper ? upperCase(r.text, locale) : r.text));
  const bounds = KANA.test(cased.join("")) || /^ja\b/i.test(locale ?? "") ? jaPhraseBounds(cased.join("")) : null;
  let at = 0;
  for (const [ri, run] of runs.entries()) {
    const text = /\p{Script=Thai}/u.test(cased[ri]!) ? thaiBreaks(cased[ri]!) : cased[ri]!;
    for (const ch of text) {
      if (bounds && ch !== "\u200b") {
        if (bounds.has(at)) breakHere();
        at += ch.length;
      }
      if (ch === "\u200b") {
        // A break that adds no space (Thai word boundaries, or typed by the writer).
        breakHere();
      } else if (ch === "\n") {
        flush();
        pendingNewline = true;
      } else if (/\s/u.test(ch)) {
        // A new line carries over a space typed right after it, not past the next word.
        const nl: boolean = pendingNewline && !cur.length;
        flush();
        pendingNewline = nl;
        pendingSpace = !nl;
      } else if (CJK.test(ch) && !bounds) {
        breakHere();
        push(ch, run.accent);
        flush();
      } else push(ch, run.accent);
    }
  }
  flush();
  return out;
}

const runsWidth = (role: FontRole, runs: Run[], size: number, locale?: string) => runs.reduce((w, r) => w + measure(role, r.text, size, locale), 0);

function appendRuns(line: Line, runs: Run[], space: boolean) {
  const add = (r: Run) => {
    const last = line[line.length - 1];
    if (last && last.accent === r.accent) last.text += r.text;
    else line.push({ ...r });
  };
  if (space && line.length) add({ text: " ", accent: line[line.length - 1]!.accent && runs[0]!.accent });
  for (const r of runs) add(r);
}

/** Splits a piece wider than the line into character chunks. */
function splitWide(role: FontRole, piece: Piece, size: number, width: number, locale?: string): Piece[] {
  const out: Piece[] = [];
  let cur: Run[] = [];
  for (const run of piece.runs)
    for (const { segment: ch } of graphemes.segment(run.text)) {
      const next = [...cur.map((r) => ({ ...r }))];
      appendRuns(next, [{ text: ch, accent: run.accent }], false);
      if (cur.length && runsWidth(role, next, size, locale) > width) {
        out.push({ runs: cur, space: out.length === 0 ? piece.space : false, newline: out.length === 0 ? piece.newline : false });
        cur = [{ text: ch, accent: run.accent }];
      } else cur = next;
    }
  if (cur.length) out.push({ runs: cur, space: out.length === 0 ? piece.space : false, newline: out.length === 0 ? piece.newline : false });
  return out;
}

export interface Wrapped {
  lines: Line[];
  /** True when a single word had to be cut to fit. */
  broke_word: boolean;
}

export function wrap(role: FontRole, markup: string, size: number, width: number, locale?: string): Wrapped {
  const lines: Line[] = [];
  let line: Line = [];
  let brokeWord = false;
  for (const p0 of pieces(parseMarkup(markup), !!role.uppercase, locale)) {
    const parts = runsWidth(role, p0.runs, size, locale) > width ? ((brokeWord = true), splitWide(role, p0, size, width, locale)) : [p0];
    for (const p of parts) {
      if (p.newline && line.length) {
        lines.push(line);
        line = [];
      }
      const candidate = line.map((r) => ({ ...r }));
      appendRuns(candidate, p.runs, p.space);
      if (line.length && runsWidth(role, candidate, size, locale) > width) {
        lines.push(line);
        line = [];
        appendRuns(line, p.runs, false);
      } else line = candidate;
    }
  }
  if (line.length) lines.push(line);
  return { lines, broke_word: brokeWord };
}

export interface Fitted {
  size: number;
  lines: Line[];
  height: number;
  /** The text does not fit even at the smallest size. */
  overflow: boolean;
  broke_word: boolean;
}

export interface FitOptions {
  max: number;
  min: number;
  width: number;
  height: number;
  line_height: number;
  max_lines?: number;
  /** The deck's language, for upper-casing (Turkish i → İ). */
  locale?: string;
}

/** The largest size at which the text fits the box without cutting a word. */
export function fit(role: FontRole, markup: string, o: FitOptions): Fitted {
  let last: Fitted | null = null;
  for (let size = o.max; size >= o.min; size -= 2) {
    const w = wrap(role, markup, size, o.width, o.locale);
    const height = w.lines.length * size * o.line_height;
    last = { size, lines: w.lines, height, overflow: false, broke_word: w.broke_word };
    if (height <= o.height && !w.broke_word && (!o.max_lines || w.lines.length <= o.max_lines)) return last;
  }
  const w = wrap(role, markup, o.min, o.width, o.locale);
  return { size: o.min, lines: w.lines, height: w.lines.length * o.min * o.line_height, overflow: true, broke_word: w.broke_word || !!last?.broke_word };
}

/** Upper-cases in the deck's language; an unknown language code falls back to plain rules. */
export function upperCase(text: string, locale?: string): string {
  try {
    return text.toLocaleUpperCase(locale ?? "en");
  } catch {
    return text.toUpperCase();
  }
}

/** Whether a line reads right to left (its first strong letter is Arabic or Hebrew). */
export function isRtl(text: string): boolean {
  const m = /[\p{Script=Arabic}\p{Script=Hebrew}]|[\p{L}]/u.exec(text);
  return !!m && /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(m[0]);
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const thaiWords = new Intl.Segmenter("th", { granularity: "word" });

const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const jaWords = new Intl.Segmenter("ja", { granularity: "word" });
/** Marks that may not start a line, or end one (Japanese line-breaking rules). */
const NO_START = /^[、。，．・：；？！ー〜…‥」』）】〕〉》”’ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ]/u;
const NO_END = /[「『（【〔〈《“‘]$/u;

/** Where a Japanese line may break: after each phrase (a word with the particles after it), as offsets. */
function jaPhraseBounds(text: string): Set<number> {
  const phrases: string[] = [];
  for (const { segment } of jaWords.segment(text)) {
    const prev = phrases[phrases.length - 1];
    const join = prev !== undefined && !/\s/u.test(segment) && !/\s$/u.test(prev) && (/^\p{Script=Hiragana}+$/u.test(segment) || NO_START.test(segment) || NO_END.test(prev) || /\p{Nd}$/u.test(prev));
    if (join) phrases[phrases.length - 1] += segment;
    else phrases.push(segment);
  }
  const out = new Set<number>();
  let at = 0;
  for (const p of phrases) {
    if (at > 0) out.add(at);
    at += p.length;
  }
  return out;
}

/** Thai has no spaces between words: mark the word boundaries so lines can break there. */
function thaiBreaks(text: string): string {
  return [...thaiWords.segment(text)].map((s) => s.segment).join("\u200b");
}
