import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { CEFR, estimateLevel, type Cefr, type SpeechSample } from "./proficiency";

/**
 * Flamingo's learning data: mistakes, vocabulary, sessions, daily challenges and weekly plans.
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

/** A word Whisper heard with low confidence: usually a pronunciation problem. */
export interface PronunciationItem {
  word: string;
  count: number;
  lastAt: string;
  tip?: string;
}

export interface FlamingoData {
  profile: string[]; // stable facts about the learner, extracted after each turn
  turns: number; // learner turns spoken: drives XP and the practice level
  samples: SpeechSample[]; // what they said in English, to measure their CEFR level (proficiency.ts)
  greetings: string[]; // recent opening lines, so Flamingo never repeats itself
  pronunciation: PronunciationItem[];
  clarity: { at: string; score: number }[]; // how clearly each spoken sentence was heard (0..1)
  mistakes: Mistake[];
  vocab: VocabItem[];
  sessions: SessionSummary[];
  practiceDays: string[]; // YYYY-MM-DD
  challenges: DailyChallenge[];
  plans: WeeklyPlan[];
}

const empty = (): FlamingoData => ({
  profile: [],
  turns: 0,
  samples: [],
  greetings: [],
  pronunciation: [],
  clarity: [],
  mistakes: [],
  vocab: [],
  sessions: [],
  practiceDays: [],
  challenges: [],
  plans: [],
});

export function dataDir() {
  if (process.env.FLAMINGO_DATA_DIR) return process.env.FLAMINGO_DATA_DIR;
  // Vercel's file system is read-only except /tmp, which is wiped when an instance restarts.
  // Good enough for a demo; a real deployment needs a durable store.
  if (process.env.VERCEL) return "/tmp/flamingo";
  return path.resolve(process.cwd(), ".data");
}

const dataFile = () => path.join(dataDir(), "flamingo.json");

export async function readData(): Promise<FlamingoData> {
  try {
    return { ...empty(), ...JSON.parse(await readFile(dataFile(), "utf8")) };
  } catch {
    return empty();
  }
}

let queue: Promise<unknown> = Promise.resolve();

/** Serializes writes so concurrent tool calls never overwrite each other. */
export function updateData<T>(fn: (data: FlamingoData) => T): Promise<T> {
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
  const tz = process.env.FLAMINGO_TIMEZONE ?? "America/Argentina/Buenos_Aires";
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
}

export const newId = () => randomUUID();

export function markPracticed(data: FlamingoData) {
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

/**
 * Two different things:
 * - `level` and `xp`: practice, a game score that rises with every turn, word and challenge;
 * - `english` / `cefr`: their actual English level, measured from what they say
 *   (proficiency.ts), null until there's enough evidence. Practicing a lot never raises it.
 */
export function levelOf(data: FlamingoData) {
  const xp =
    data.turns * 5 +
    data.vocab.length * 10 +
    data.sessions.length * 20 +
    data.challenges.filter((c) => c.completed).length * 50;
  const level = Math.floor(Math.sqrt(xp / 25)) + 1;
  const xpForLevel = (l: number) => (l - 1) ** 2 * 25;
  const judged = data.sessions
    .map((s) => s.estimatedLevel)
    .filter((l): l is Cefr => CEFR.includes(l as Cefr))
    .slice(-5);
  const english = estimateLevel(data.samples ?? [], judged);
  return {
    level,
    xp,
    english,
    cefr: english.cefr,
    nextLevelXp: xpForLevel(level + 1),
    levelProgress: (xp - xpForLevel(level)) / (xpForLevel(level + 1) - xpForLevel(level)),
  };
}

/** Records how clearly a sentence was heard and which words were unclear (pronunciation stats). */
export function recordSpeech(data: FlamingoData, clarity: number | null, unclearWords: string[], at = new Date().toISOString()) {
  if (clarity !== null) data.clarity = [...data.clarity, { at, score: clarity }].slice(-200);
  for (const word of unclearWords) {
    const item = data.pronunciation.find((p) => p.word === word);
    if (item) {
      item.count += 1;
      item.lastAt = at;
    } else data.pronunciation.push({ word, count: 1, lastAt: at });
  }
}

export function progressSummary(data: FlamingoData) {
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
    ...levelOf(data),
    profile: data.profile,
    recentGreetings: data.greetings.slice(-8),
    clarity: data.clarity.length
      ? Math.round((data.clarity.slice(-20).reduce((a, c) => a + c.score, 0) / Math.min(20, data.clarity.length)) * 100)
      : null,
    hardWords: [...data.pronunciation].sort((a, b) => b.count - a.count).slice(0, 10),
    topCategories,
    recentMistakes: data.mistakes.slice(-8),
    recentVocab: data.vocab.slice(-8),
    lastSession: data.sessions.at(-1) ?? null,
    todaysChallenge: data.challenges.find((c) => c.date === today()) ?? null,
    currentPlan: data.plans.at(-1) ?? null,
  };
}
