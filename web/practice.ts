import type { Heard, WordScore } from "./voice";

/**
 * Pronunciation practice scoring. Pure functions (no DOM, no audio), so they are unit-tested in
 * tests/practice.test.ts.
 */

/** A word reduced to its letters, for comparing what was said with what was expected. */
export const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}'-]/gu, "");

/** Color of a word by how sure speech recognition was about it. */
export const grade = (p: number) => (p >= 0.8 ? "good" : p >= 0.55 ? "ok" : "bad");

/** Practice: say at least 70% of the phrase well and you move on; below that, repeat it. */
export const PASS = 0.7;

/** How a spoken attempt matched the target phrase: per target word, its score or null if missed. */
export type Attempt = { target: string; marks: (number | null)[]; score: number };

export function compare(target: string, heard: Heard): Attempt {
  const t = target.split(/\s+/).filter((x) => norm(x));
  const h: WordScore[] = heard.words?.length
    ? heard.words
    : heard.text.split(/\s+/).map((word) => ({ word, probability: heard.clarity ?? 0.85 }));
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
