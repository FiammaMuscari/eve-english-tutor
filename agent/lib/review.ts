/**
 * Spaced retrieval for what the learner is still acquiring: the words they mispronounce and the
 * expressions Flamingo taught them. Each item sits in a box (Leitner); recalling it when it is due
 * moves it one box up and pushes the next review further away, a miss sends it back to the start.
 * Reviews spread over days are remembered far longer than the same reviews in one sitting, and
 * having to produce the item beats hearing it again (docs/RESEARCH.md, "Spacing and retrieval").
 *
 * Pure functions on plain data: no clock, no storage. Days are YYYY-MM-DD strings.
 */

/** Days until the next review after each successful recall: an expanding schedule. */
export const INTERVALS = [1, 3, 7, 14, 30] as const;

/** Recalled on three separate, spaced days: it counts as learned (and leaves the "repeat these" list). */
export const LEARNED_BOX = 3;

export interface Reviewable {
  /** 0 = new or just missed; each spaced recall adds one, up to INTERVALS.length. */
  box?: number;
  /** The day it comes up again (YYYY-MM-DD). Missing = due now (new items, and data saved before this existed). */
  due?: string;
}

export function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const isDue = (item: Reviewable, day: string) => !item.due || item.due <= day;
export const isLearned = (item: Reviewable) => (item.box ?? 0) >= LEARNED_BOX;

/**
 * The learner had a chance to produce the item. A miss restarts it (due again right away, so it
 * comes back later in this same chat). A hit counts only when the item was due: saying it five
 * times in a row today is one recall, not five.
 */
export function recall(item: Reviewable, ok: boolean, day: string) {
  if (!ok) {
    item.box = 0;
    item.due = day;
    return;
  }
  if (!isDue(item, day)) return;
  const box = Math.min((item.box ?? 0) + 1, INTERVALS.length);
  item.box = box;
  item.due = addDays(day, INTERVALS[box - 1]!);
}

/** What's due on `day`, the longest-waiting first (never-scheduled items count as waiting longest). */
export function dueOn<T extends Reviewable>(items: T[], day: string): T[] {
  return items
    .filter((i) => isDue(i, day))
    .sort((a, b) => (a.due ?? "").localeCompare(b.due ?? "") || (a.box ?? 0) - (b.box ?? 0));
}

const letters = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * True when the learner used the expression in what they said. Small inflections count
 * ("call it a day" in "we called it a day"), a leading "to" doesn't matter ("to give up").
 */
export function usedTerm(text: string, term: string) {
  const said = ` ${letters(text)} `;
  const words = letters(term)
    .replace(/^to /, "")
    .split(" ")
    .filter(Boolean);
  if (!words.length) return false;
  const stem = (w: string) => (w.length > 4 ? w.replace(/(ing|ed|es|s|e)$/, "") : w);
  const pattern = words.map((w) => `${stem(w)}[a-z']*`).join(" ");
  return new RegExp(` ${pattern} `).test(said);
}
