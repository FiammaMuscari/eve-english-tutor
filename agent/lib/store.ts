import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { CEFR, estimateLevel, type Cefr, type SpeechSample } from "./proficiency";
import { dueOn, isLearned, recall, usedTerm, type Reviewable } from "./review";
import { getDoc, putDoc, setDoc, usesSupabase } from "./supabase";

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

export interface VocabItem extends Reviewable {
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
  /** Recorded by the app when the learner left (Nueva, another topic, closing): no recap from Flamingo. */
  auto?: boolean;
  /** Turns spoken in it (app-recorded sessions). */
  turns?: number;
}

const ES_WORDS = new Set(
  "el la los las un una unos unas de del al que y en es te se lo le nos mi tu su con por para muy mucho mucha más pero como cuando qué cómo está estoy estar ser soy eres tengo tener hace hacer hay algo alguien todo nada aquí hoy".split(" "),
);
const EN_WORDS = new Set(
  "the an to of and is are am i you she it we they my your his her our this that in on at for with do does did have had not be was were can will would so very up out about get got let by often when what".split(" "),
);

/** Little words of each language in a text. Words both share ("a", "he", "has") count for neither. */
function littleWords(text: string) {
  const words = text.toLowerCase().match(/[a-z']+/g) ?? [];
  let es = 0;
  let en = 0;
  words.forEach((w, i) => {
    // "Me cuesta", "me gusta": Spanish opens a phrase with "me", English doesn't.
    if (ES_WORDS.has(w) || (w === "me" && i === 0)) es++;
    if (EN_WORDS.has(w)) en++;
  });
  return { es, en };
}
const ACCENTS = /[¿¡ñáéíóú]/i;

/** True for text written in Spanish: its accents and marks, or more Spanish little words than English ones. */
export function looksSpanish(text: string) {
  if (ACCENTS.test(text)) return true;
  const { es, en } = littleWords(text);
  return es > en;
}

/** True for text clearly written in English (an explanation in English where a Spanish meaning belongs). */
export function looksEnglish(text: string) {
  if (ACCENTS.test(text)) return false;
  const { es, en } = littleWords(text);
  return en > es;
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-zñáéíóúü ]+/g, " ").replace(/\s+/g, " ").trim();
/** Word-by-word translations from Spanish that pass for English: never something to learn. */
const CALQUE = /\b(it costs me|costs me a lot|i have \d+ years|i have (hungry|thirsty|cold|hot|sleep|reason)|i am agree|make a photo|in this moment)\b/i;

/**
 * The expressions to learn, tidy: always the natural English on one side and its Spanish meaning
 * on the other. The small model sometimes saves them the other way round, explains a word in
 * English, saves the learner's own wrong sentence, a bare sound ("th"), or the same thing twice:
 * those are swapped back, dropped and merged here.
 */
export function cleanVocab(vocab: VocabItem[], mistakes: Pick<Mistake, "original">[] = []): VocabItem[] {
  const wrong = new Set(mistakes.map((m) => plain(m.original)));
  const out: VocabItem[] = [];
  for (const raw of vocab) {
    const swapped = looksSpanish(raw.term) && !looksSpanish(raw.meaning);
    const item = swapped ? { ...raw, term: raw.meaning, meaning: raw.term } : raw;
    const term = plain(item.term);
    if (term.replace(/ /g, "").length < 3 || looksSpanish(item.term) || wrong.has(term) || CALQUE.test(item.term)) continue;
    if (looksEnglish(item.meaning)) continue; // no Spanish meaning to show
    const meaning = plain(item.meaning);
    // The same thing saved twice: the later one is the corrected one. Same English always counts; the same
    // Spanish only for an entry saved the other way round (its twin is the literal attempt at that Spanish),
    // since two different expressions can share a meaning ("awesome" and "great").
    const twin = out.findIndex((o) => plain(o.term) === term || (swapped && meaning && plain(o.meaning) === meaning));
    if (twin >= 0) out[twin] = { ...item, box: out[twin]!.box ?? item.box, due: out[twin]!.due ?? item.due };
    else out.push(item);
  }
  return out;
}

/** What each app topic id means, in English, for the session list. */
const TOPIC_NAMES: Record<string, string> = {
  "": "a free chat",
  pronunciation: "pronunciation practice",
  "small-talk": "small talk",
  work: "English at work",
  travel: "travel",
  restaurant: "food and restaurants",
};

/**
 * The learner left a session (the app tells us): it counts as one, unless Flamingo already saved
 * its recap for it (a goodbye) or the app sent this one before. Sessions with nothing said don't count.
 */
export function recordSessionEnd(
  data: FlamingoData,
  end: { id: string; topic: string; turns: number; startedAt: string },
): boolean {
  if (!end.id || end.turns < 1) return false;
  if (data.sessions.some((s) => s.id === end.id || s.at >= end.startedAt)) return false;
  data.sessions.push({
    id: end.id,
    at: new Date().toISOString(),
    topic: TOPIC_NAMES[end.topic] ?? end.topic,
    didWell: "",
    toPractice: "",
    newExpression: "",
    auto: true,
    turns: Math.round(end.turns),
  });
  return true;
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
export interface PronunciationItem extends Reviewable {
  word: string;
  count: number;
  lastAt: string;
  tip?: string;
}

/** Who the learner is, so every chat is about their world (their job's English, their interests). */
export interface About {
  /** Their job, trade or field of study, as they said it: "professional kitchen (line cook)". */
  world: string;
  interests: string[];
}

/** What a turn revealed about the learner: the latest job wins, interests add up (the newest 8 stay). */
export function learnAbout(data: FlamingoData, found: { world?: string; interests?: string[] }) {
  const about = (data.about ??= { world: "", interests: [] });
  const world = (found.world ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (world && !/^(none|unknown|n\/a|not (said|mentioned|stated))$/i.test(world)) about.world = world;
  const known = new Set(about.interests.map((i) => i.toLowerCase()));
  for (const raw of found.interests ?? []) {
    const interest = raw.replace(/\s+/g, " ").trim().slice(0, 40);
    if (interest && !known.has(interest.toLowerCase())) {
      about.interests.push(interest);
      known.add(interest.toLowerCase());
    }
  }
  about.interests = about.interests.slice(-8);
}

export interface FlamingoData {
  profile: string[]; // stable facts about the learner, extracted after each turn
  about: About;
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
  about: { world: "", interests: [] },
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
  // Without a Blob store, Vercel can only write to /tmp: each server instance has its own and
  // wipes it on restart, so the dashboard may not see what the chat saved. Connect a Blob store.
  if (process.env.VERCEL) return "/tmp/flamingo";
  return path.resolve(process.cwd(), ".data");
}

/**
 * Every visitor has their own progress. The app gives each device a random id and sends it with
 * every request (web/learner.ts); the eve channel turns it into the session's caller
 * (agent/channels/eve.ts), so tools, hooks and instructions know whose progress to read. There is
 * no sign-in: the id is a key only that device holds. Callers without one (schedules, the eve
 * TUI, an old cached page) share the "guest" progress, which holds nothing personal of anyone's.
 */
export const GUEST = "guest";
export const LEARNER_HEADER = "x-flamingo-learner";
const DEVICE = "dev_";

/** A learner id safe to use in a file name; anything else is the guest. */
export function learnerKey(id?: string | null) {
  const key = (id ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
  return key.length >= 16 && key === id ? key : GUEST;
}

/** The session's caller for a device (see agent/channels/eve.ts). */
export function deviceAuth(learner: string) {
  return { attributes: {}, authenticator: "device", principalId: `${DEVICE}${learner}`, principalType: "user" as const };
}

type Caller = { principalId?: string | null } | null | undefined;
/** Whose progress this is: from a request of the app, or from the session an eve tool, hook or instruction runs in. */
export function learnerOf(source: Request | { session?: { auth?: { initiator?: Caller; current?: Caller } | null } } | null | undefined) {
  if (!source) return GUEST;
  if (typeof (source as Request).headers?.get === "function") return learnerKey((source as Request).headers.get(LEARNER_HEADER));
  const auth = (source as { session?: { auth?: { initiator?: Caller; current?: Caller } | null } }).session?.auth;
  const id = [auth?.initiator?.principalId, auth?.current?.principalId].find((p) => p?.startsWith(DEVICE));
  return id ? learnerKey(id.slice(DEVICE.length)) : GUEST;
}

/**
 * What they are learning. An English speaker learning Spanish uses the app "the other way round":
 * the app adds `_es` to the device's id, so that side has its own progress, memory and sessions,
 * and switching back and forth never mixes the two.
 */
export const SPANISH = "_es";
export function learningOf(source: Parameters<typeof learnerOf>[0]): "en" | "es" {
  return learnerOf(source).endsWith(SPANISH) ? "es" : "en";
}

/** No learner: the single file from before visitors had their own (tests and old data only). */
const docPath = (learner?: string) => (learner === undefined ? "flamingo.json" : `learners/${learnerKey(learner)}.json`);
const dataFile = (learner?: string) => path.join(dataDir(), docPath(learner));

/**
 * On Vercel, the progress lives in one private Vercel Blob when a store is connected (durable,
 * shared by every instance). Locally it stays in .data/ even though `vercel env pull` copies the
 * Blob token into .env.local, so testing on your PC never touches the real progress
 * (FLAMINGO_STORAGE=blob opts in).
 */
export const BLOB_PATH = "flamingo/progress.json";
const blobPath = (learner?: string) => (learner === undefined ? BLOB_PATH : `flamingo/learners/${learnerKey(learner)}.json`);
export function usesBlob() {
  if (process.env.FLAMINGO_DATA_DIR || usesSupabase()) return false;
  if (!process.env.VERCEL && process.env.FLAMINGO_STORAGE !== "blob") return false;
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN || (process.env.BLOB_STORE_ID && process.env.VERCEL_OIDC_TOKEN));
}

type Stored = { data: FlamingoData; etag?: string };

async function readStored(learner?: string): Promise<Stored> {
  if (usesSupabase()) {
    const found = await getDoc<FlamingoData>(docPath(learner));
    return found ? { data: { ...empty(), ...found.body }, etag: String(found.version) } : { data: empty() };
  }
  if (!usesBlob()) {
    try {
      return { data: { ...empty(), ...JSON.parse(await readFile(dataFile(learner), "utf8")) } };
    } catch {
      return { data: empty() };
    }
  }
  const { get } = await import("@vercel/blob");
  const found = await get(blobPath(learner), { access: "private", useCache: false });
  if (!found || found.statusCode !== 200) return { data: empty() };
  const text = await new Response(found.stream).text();
  // GET answers with a weak ETag (W/"…") but put's ifMatch compares the strong one: with the
  // prefix every save looked like a conflict and progress was never written.
  return { data: { ...empty(), ...JSON.parse(text) }, etag: found.blob.etag.replace(/^W\//, "") };
}

/** Writes only if nobody else wrote since we read (ETag); false means "read again and retry". */
async function writeStored(data: FlamingoData, etag?: string, learner?: string): Promise<boolean> {
  if (usesSupabase()) return putDoc(docPath(learner), data, etag === undefined ? undefined : Number(etag));
  if (!usesBlob()) {
    const file = dataFile(learner);
    await mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${randomUUID()}.tmp`;
    await writeFile(tmp, JSON.stringify(data, null, 2));
    await rename(tmp, file);
    return true;
  }
  const { put, BlobPreconditionFailedError } = await import("@vercel/blob");
  try {
    await put(blobPath(learner), JSON.stringify(data), {
      access: "private",
      contentType: "application/json",
      addRandomSuffix: false,
      cacheControlMaxAge: 60,
      ...(etag ? { ifMatch: etag } : { allowOverwrite: false }),
    });
    return true;
  } catch (err) {
    // Another server instance wrote first (changed ETag, or created the file first).
    if (err instanceof BlobPreconditionFailedError || /already exists/i.test(String(err))) return false;
    throw err;
  }
}

/** A small JSON document next to the progress files (an account's pointer to its learner). */
export async function readDoc<T>(relative: string): Promise<T | null> {
  try {
    if (usesSupabase()) return (await getDoc<T>(relative))?.body ?? null;
    if (!usesBlob()) return JSON.parse(await readFile(path.join(dataDir(), relative), "utf8")) as T;
    const { get } = await import("@vercel/blob");
    const found = await get(`flamingo/${relative}`, { access: "private", useCache: false });
    if (!found || found.statusCode !== 200) return null;
    return JSON.parse(await new Response(found.stream).text()) as T;
  } catch {
    return null;
  }
}

export async function writeDoc(relative: string, doc: unknown) {
  if (usesSupabase()) return setDoc(relative, doc);
  if (!usesBlob()) {
    const file = path.join(dataDir(), relative);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(doc));
    return;
  }
  const { put } = await import("@vercel/blob");
  await put(`flamingo/${relative}`, JSON.stringify(doc), {
    access: "private",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
  });
}

export async function readData(learner?: string): Promise<FlamingoData> {
  try {
    return (await readStored(learner)).data;
  } catch (err) {
    console.warn("[flamingo] couldn't read progress", err);
    return empty();
  }
}

let queue: Promise<unknown> = Promise.resolve();

/**
 * Serializes writes in this instance, and retries when another instance changed the data in
 * between (Blob ETags), so concurrent turns never overwrite each other.
 */
export function updateData<T>(fn: (data: FlamingoData) => T, learner?: string): Promise<T> {
  const run = queue.then(async () => {
    for (let attempt = 1; ; attempt++) {
      const { data, etag } = await readStored(learner);
      const result = fn(data);
      if (await writeStored(data, etag, learner)) return result;
      if (attempt >= 6) throw new Error("Progress changed too often in a row; not saved.");
      await new Promise((r) => setTimeout(r, 50 * attempt + Math.random() * 100));
    }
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

/**
 * Records how clearly a sentence was heard and which words were unclear (pronunciation stats).
 * `saidWords` are the words heard clearly: a hard word among them is a successful recall, an
 * unclear one a miss, and both move its spaced review (review.ts).
 */
export function recordSpeech(
  data: FlamingoData,
  clarity: number | null,
  unclearWords: string[],
  at = new Date().toISOString(),
  saidWords: string[] = [],
) {
  const day = localDate(new Date(at));
  if (clarity !== null) data.clarity = [...data.clarity, { at, score: clarity }].slice(-200);
  const unclear = new Set(unclearWords);
  for (const word of unclear) {
    let item = data.pronunciation.find((p) => p.word === word);
    if (item) {
      item.count += 1;
      item.lastAt = at;
    } else data.pronunciation.push((item = { word, count: 1, lastAt: at }));
    recall(item, false, day);
  }
  for (const word of new Set(saidWords)) {
    if (unclear.has(word)) continue;
    const item = data.pronunciation.find((p) => p.word === word);
    if (item) recall(item, true, day);
  }
}

/** The learner used expressions Flamingo taught them: each one due for review moves on (review.ts). */
export function recordVocabUse(data: FlamingoData, said: string, at = new Date().toISOString()) {
  const day = localDate(new Date(at));
  const used = data.vocab.filter((v) => usedTerm(said, v.term));
  for (const v of used) recall(v, true, day);
  return used.length;
}

/**
 * What to bring back today: hard words and taught expressions whose spaced review is due, and how
 * many are already learned. A word heard wrong only once may be the recognizer's slip, so words
 * missed more often come first.
 */
export function reviewQueue(data: FlamingoData, day = today()) {
  const words = dueOn(data.pronunciation.filter((p) => !isLearned(p)), day).sort((a, b) => b.count - a.count);
  const vocab = dueOn(cleanVocab(data.vocab, data.mistakes).filter((v) => !isLearned(v)), day);
  return {
    words: words.slice(0, 4).map((w) => w.word),
    vocab: vocab.slice(0, 3).map((v) => ({ term: v.term, meaning: v.meaning })),
    due: words.length + vocab.length,
    learned: data.pronunciation.filter(isLearned).length + cleanVocab(data.vocab, data.mistakes).filter(isLearned).length,
  };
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
    about: data.about ?? { world: "", interests: [] },
    recentGreetings: data.greetings.slice(-8),
    clarity: data.clarity.length
      ? Math.round((data.clarity.slice(-20).reduce((a, c) => a + c.score, 0) / Math.min(20, data.clarity.length)) * 100)
      : null,
    // Words recalled on three spaced days are learned: they leave the list.
    hardWords: data.pronunciation
      .filter((p) => !isLearned(p))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10),
    review: reviewQueue(data),
    topCategories,
    recentMistakes: data.mistakes.slice(-8),
    recentVocab: cleanVocab(data.vocab, data.mistakes).slice(-8),
    lastSession: data.sessions.at(-1) ?? null,
    todaysChallenge: data.challenges.find((c) => c.date === today()) ?? null,
    currentPlan: data.plans.at(-1) ?? null,
  };
}
