import type { Heard, WordScore } from "./voice";

/**
 * Pronunciation practice scoring. Pure functions (no DOM, no audio), so they are unit-tested in
 * tests/practice.test.ts.
 */

/** A word reduced to its letters, for comparing what was said with what was expected. */
export const norm = (w: string) =>
  w
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^\p{L}'-]/gu, "");

/** Color of a word by how sure speech recognition was about it. */
export const grade = (p: number) => (p >= 0.8 ? "good" : p >= 0.55 ? "ok" : "bad");

/** Practice: say at least 70% of the phrase well and you move on; below that, repeat it. */
export const PASS = 0.7;

/** How a spoken attempt matched the target phrase: per target word, its score or null if missed. */
export type Attempt = { target: string; marks: (number | null)[]; score: number };

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const ORDINAL: Record<string, string> = { one: "first", two: "second", three: "third", five: "fifth", eight: "eighth", nine: "ninth", twelve: "twelfth" };

/** 0–9999 in words, the way it's said: 21 → "twenty one", 1990 → "nineteen ninety". */
function numberWords(n: number): string[] {
  if (n < 20) return [ONES[n]!];
  if (n < 100) return n % 10 ? [TENS[Math.floor(n / 10)]!, ONES[n % 10]!] : [TENS[n / 10]!];
  if (n < 1000) return [ONES[Math.floor(n / 100)]!, "hundred", ...(n % 100 ? numberWords(n % 100) : [])];
  if (n >= 1100 && n < 2000 && n % 100) return [...numberWords(Math.floor(n / 100)), ...numberWords(n % 100)];
  return [...numberWords(Math.floor(n / 1000)), "thousand", ...(n % 1000 ? numberWords(n % 1000) : [])];
}

function ordinalWords(n: number): string[] {
  const w = numberWords(n);
  const last = w.pop()!;
  const ord = ORDINAL[last] ?? (last.endsWith("y") ? `${last.slice(0, -1)}ieth` : `${last}th`);
  return [...w, ord];
}

/**
 * Speech recognition writes what you say as digits ("three o'clock" → "3:00", "ten percent" →
 * "10%"); the phrase on screen spells them out. Turn digits back into the spoken words so saying
 * it right is never marked wrong.
 */
export function spellOut(word: string): string[] {
  const w = word.toLowerCase().replace(/[.,!?;:]+$/, "");
  if (!/\d/.test(w)) return [word];
  let m = /^(\d{1,2}):(\d{2})(am|pm|a\.m\.|p\.m\.)?$/.exec(w);
  if (m) {
    const [h, min] = [Number(m[1]), Number(m[2])];
    const tail = m[3] ? [m[3].replace(/\./g, "")] : [];
    if (min === 0) return [...numberWords(h), ...(m[3] ? [] : ["o'clock"]), ...tail];
    return [...numberWords(h), ...(min < 10 ? ["oh", ...numberWords(min)] : numberWords(min)), ...tail];
  }
  if ((m = /^\$(\d+)$/.exec(w))) return [...numberWords(Number(m[1])), "dollars"];
  if ((m = /^(\d+)%$/.exec(w))) return [...numberWords(Number(m[1])), "percent"];
  if ((m = /^(\d+)(st|nd|rd|th)$/.exec(w))) return ordinalWords(Number(m[1]));
  if ((m = /^(\d+)(am|pm|a\.m\.|p\.m\.)$/.exec(w))) return [...numberWords(Number(m[1])), m[2]!.replace(/\./g, "")];
  if ((m = /^\d+$/.exec(w)) && Number(w) < 10000) return numberWords(Number(w));
  return [word];
}

const spelled = (words: WordScore[]) => words.flatMap((w) => spellOut(w.word).map((word) => ({ ...w, word })));

/** The phrase's words as they're said (digits spelled out), as they appear in an Attempt. */
export const phraseWords = (target: string) =>
  target
    .split(/\s+/)
    .flatMap((x) => spellOut(x))
    .filter((x) => norm(x));

export function compare(target: string, heard: Heard): Attempt {
  const t = phraseWords(target);
  const h: WordScore[] = spelled(
    heard.words?.length
      ? heard.words
      : heard.text.split(/\s+/).map((word) => ({ word, probability: heard.clarity ?? 0.85 })),
  );
  const tn = t.map(norm);
  const hn = h.map((w) => norm(w.word));
  // Longest common subsequence: which target words were actually said, in order.
  const L = Array.from({ length: tn.length + 1 }, () => new Array<number>(hn.length + 1).fill(0));
  for (let i = tn.length - 1; i >= 0; i--)
    for (let j = hn.length - 1; j >= 0; j--)
      L[i]![j] = tn[i] === hn[j] ? 1 + L[i + 1]![j + 1]! : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  const marks: (number | null)[] = new Array(tn.length).fill(null);
  for (let i = 0, j = 0; i < tn.length && j < hn.length; ) {
    if (tn[i] === hn[j]) marks[i++] = h[j++]!.probability;
    else if (L[i + 1]![j]! >= L[i]![j + 1]!) i++;
    else j++;
  }
  const score = marks.reduce<number>((a, p) => a + (p ?? 0), 0) / Math.max(1, tn.length);
  return { target: t.join(" "), marks, score };
}

/** True when what the mic heard is mostly the line Flamingo just said (its own voice leaking in). */
export function isEcho(said: string, heard: string) {
  const mine = new Set(said.split(/\s+/).map(norm).filter(Boolean));
  const words = heard.split(/\s+/).map(norm).filter(Boolean);
  return words.length >= 5 && words.filter((w) => mine.has(w)).length / words.length >= 0.8;
}
