import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Coach's learning data: mistakes, vocabulary, sessions, daily challenges and weekly plans.
 * Stored as one JSON file so the dashboard can read it. Single learner (personal tutor).
 */

export type MistakeCategory =
  | "verb-tense"
  | "grammar"
  | "word-choice"
  | "preposition"
  | "article"
  | "word-order"
  | "spanish-calque"
  | "pronunciation"
  | "other";

export interface Mistake {
  id: string;
  at: string;
  original: string;
  correction: string;
  category: MistakeCategory;
  explanation: string;
}

export interface VocabItem {
  id: string;
  at: string;
  term: string;
  meaning: string;
  example: string;
}

export interface SessionSummary {
  id: string;
  at: string;
  topic: string;
  didWell: string;
  toPractice: string;
  newExpression: string;
  estimatedLevel?: string;
}

export interface DailyChallenge {
  date: string; // YYYY-MM-DD
  title: string;
  task: string;
  focus: string;
  completed: boolean;
}

export interface WeeklyPlan {
  createdAt: string;
  weekOf: string;
  goals: string[];
  days: { day: string; focus: string; activity: string }[];
  notes: string;
}

export interface CoachData {
  mistakes: Mistake[];
  vocab: VocabItem[];
  sessions: SessionSummary[];
  practiceDays: string[]; // YYYY-MM-DD
  challenges: DailyChallenge[];
  plans: WeeklyPlan[];
}

const empty = (): CoachData => ({
  mistakes: [],
  vocab: [],
  sessions: [],
  practiceDays: [],
  challenges: [],
  plans: [],
});

export function dataDir() {
  return process.env.COACH_DATA_DIR ?? path.resolve(process.cwd(), ".data");
}

const dataFile = () => path.join(dataDir(), "coach.json");

export async function readData(): Promise<CoachData> {
  try {
    return { ...empty(), ...JSON.parse(await readFile(dataFile(), "utf8")) };
  } catch {
    return empty();
  }
}

let queue: Promise<unknown> = Promise.resolve();

/** Serializes writes so concurrent tool calls never overwrite each other. */
export function updateData<T>(fn: (data: CoachData) => T): Promise<T> {
  const run = queue.then(async () => {
    const data = await readData();
    const result = fn(data);
    await mkdir(dataDir(), { recursive: true });
    const tmp = `${dataFile()}.${randomUUID()}.tmp`;
    await writeFile(tmp, JSON.stringify(data, null, 2));
    await rename(tmp, dataFile());
    return result;
  });
  queue = run.catch(() => undefined);
  return run;
}

export const today = () => localDate(new Date());

export function localDate(d: Date) {
  const tz = process.env.COACH_TIMEZONE ?? "America/Argentina/Buenos_Aires";
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
}

export const newId = () => randomUUID();

export function markPracticed(data: CoachData) {
  const d = today();
  if (!data.practiceDays.includes(d)) data.practiceDays.push(d);
}

/** Consecutive practice days ending today (or yesterday, if today isn't done yet). */
export function streak(days: string[]) {
  const set = new Set(days);
  const cursor = new Date();
  if (!set.has(localDate(cursor))) cursor.setDate(cursor.getDate() - 1);
  let count = 0;
  while (set.has(localDate(cursor))) {
    count++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

export function progressSummary(data: CoachData) {
  const byCategory: Record<string, number> = {};
  for (const m of data.mistakes) byCategory[m.category] = (byCategory[m.category] ?? 0) + 1;
  const topCategories = Object.entries(byCategory)
    .sort((a, b) => b[1] - a[1])
    .map(([category, count]) => ({ category, count }));
  return {
    totals: {
      mistakes: data.mistakes.length,
      vocab: data.vocab.length,
      sessions: data.sessions.length,
      practiceDays: data.practiceDays.length,
    },
    streakDays: streak(data.practiceDays),
    topCategories,
    recentMistakes: data.mistakes.slice(-8),
    recentVocab: data.vocab.slice(-8),
    lastSession: data.sessions.at(-1) ?? null,
    todaysChallenge: data.challenges.find((c) => c.date === today()) ?? null,
    currentPlan: data.plans.at(-1) ?? null,
  };
}
