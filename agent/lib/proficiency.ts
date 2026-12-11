/**
 * The learner's English level (CEFR), measured from what they actually say: never from how much
 * they've practiced. Each spoken English turn becomes a sample; the level comes from the most
 * recent ones, and only once there's enough evidence.
 *
 * Five measurable signals, each mapped to a 0..5 scale (A1..C2), then weighted:
 * - length: words per turn (longer, fuller answers come with higher levels);
 * - variety: different words / words, over a moving window (MATTR), so it doesn't depend on
 *   how much they talked;
 * - linking: connectors and subordinate clauses per turn (because, when, although, which…);
 * - tenses: how many verb forms they use (past, perfect, future, continuous, conditional…);
 * - accuracy: real mistakes per 100 words (from the per-turn analysis).
 * Plus the model's own CEFR judgment of each turn (and of each session), blended in when there
 * are enough of them. Short replies ("yes", "okay") aren't samples: they say nothing about level.
 */

export const CEFR = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type Cefr = (typeof CEFR)[number];

export interface SpeechSample {
  at: string;
  /** What they said in English (speech recognition text, notes removed). */
  text: string;
  /** Mistakes the analysis found in this turn; undefined if the analysis didn't run. */
  mistakes?: number;
  /** The model's CEFR judgment of this turn, when it had enough to go on. */
  judged?: Cefr;
}

/** How many recent samples the level is measured on (recent ability, not the first day's). */
export const WINDOW = 40;
/** Below this the level is "still measuring". */
export const MIN_SAMPLES = 4;
export const MIN_WORDS = 40;
/**
 * A first, provisional level comes much sooner: one real sentence is enough to place someone
 * roughly, and seeing "still measuring" every time they open their progress is no answer at all.
 * It is marked provisional until MIN_SAMPLES and MIN_WORDS are reached.
 */
export const EARLY_SAMPLES = 1;
export const EARLY_WORDS = 6;

export const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z'\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => /[a-z]/.test(w));

const LINKERS = new Set([
  "because", "so", "but", "although", "though", "while", "when", "whenever", "if", "unless", "since",
  "which", "who", "whose", "where", "whereas", "however", "therefore", "until", "before", "after",
  "actually", "anyway", "besides", "otherwise", "meanwhile", "instead", "whether",
]);

const IRREGULAR_PAST = new Set(
  "was were had did went said made got took came saw knew thought told gave found felt left kept began brought bought taught caught ate drank wrote spoke met paid ran sat stood understood heard lost won sent spent built became forgot chose".split(" "),
);
const PARTICIPLE = /^(been|done|gone|seen|known|taken|given|eaten|written|spoken|chosen|forgotten|\w+ed|made|had|got|gotten|told|found|felt|left|kept|brought|bought|taught|thought|heard|lost|won|sent|spent|built|become|met|paid|understood)$/;

/** Which verb forms a text uses. */
export function tensesIn(text: string) {
  const w = words(text);
  const found = new Set<string>();
  w.forEach((word, i) => {
    const next = w[i + 1] ?? "";
    const after = w[i + 2] ?? "";
    if (IRREGULAR_PAST.has(word) || (/\w{3,}ed$/.test(word) && !["need", "used"].includes(word))) found.add("past");
    if (["have", "has", "i've", "you've", "we've", "they've", "she's", "he's"].includes(word) && (PARTICIPLE.test(next) || PARTICIPLE.test(after)))
      found.add("perfect");
    if (word === "will" || word === "i'll" || word === "won't" || (word === "going" && next === "to")) found.add("future");
    if (["am", "is", "are", "was", "were", "i'm", "you're", "we're", "they're", "it's"].includes(word) && /\w{2,}ing$/.test(next))
      found.add("continuous");
    if (["would", "could", "might", "should", "i'd", "you'd"].includes(word)) found.add("conditional");
    if (["is", "are", "was", "were", "be", "been"].includes(word) && /\w+ed$/.test(next) && next !== "need") found.add("passive");
  });
  return found;
}

/** Moving-average type/token ratio: vocabulary variety that doesn't shrink with longer talk. */
export function mattr(tokens: string[], window = 40) {
  if (tokens.length < window) return tokens.length ? new Set(tokens).size / tokens.length : 0;
  let sum = 0;
  const counts = new Map<string, number>();
  for (let i = 0; i < tokens.length; i++) {
    counts.set(tokens[i]!, (counts.get(tokens[i]!) ?? 0) + 1);
    if (i >= window) {
      const out = tokens[i - window]!;
      const c = counts.get(out)! - 1;
      if (c) counts.set(out, c);
      else counts.delete(out);
    }
    if (i >= window - 1) sum += counts.size / window;
  }
  return sum / (tokens.length - window + 1);
}

/** Maps a value onto 0..5 by straight lines between reference points (one per CEFR level). */
function scale(value: number, points: [number, number][]) {
  const sorted = [...points].sort((a, b) => a[0] - b[0]);
  if (value <= sorted[0]![0]) return sorted[0]![1];
  for (let i = 1; i < sorted.length; i++) {
    const [x1, y1] = sorted[i]!;
    const [x0, y0] = sorted[i - 1]!;
    if (value <= x1) return y0 + ((value - x0) / (x1 - x0)) * (y1 - y0);
  }
  return sorted.at(-1)![1];
}

export type Signal = { key: string; label: string; value: string; score: number; weight: number };

export interface LevelEstimate {
  /** null while there isn't enough evidence yet. */
  cefr: Cefr | null;
  /** 0 (A1) .. 5 (C2), continuous: where inside the band they are. */
  score: number | null;
  confidence: "baja" | "media" | "alta" | null;
  samples: number;
  words: number;
  /** What's still needed before the estimate stops being provisional. */
  needs: { samples: number; words: number };
  /** True while it rests on very little speech (under MIN_SAMPLES or MIN_WORDS). */
  provisional?: boolean;
  signals: Signal[];
}

/**
 * The level from recent speech samples, plus session-level judgments from the tutor.
 */
export function estimateLevel(all: SpeechSample[], sessionJudgments: Cefr[] = []): LevelEstimate {
  const samples = all.slice(-WINDOW);
  const tokens = samples.flatMap((s) => words(s.text));
  const needs = {
    samples: Math.max(0, MIN_SAMPLES - samples.length),
    words: Math.max(0, MIN_WORDS - tokens.length),
  };
  const base = { samples: samples.length, words: tokens.length, needs };
  if (samples.length < EARLY_SAMPLES || tokens.length < EARLY_WORDS)
    return { ...base, cefr: null, score: null, confidence: null, signals: [] };
  const provisional = Boolean(needs.samples || needs.words);

  const perTurn = tokens.length / samples.length;
  const variety = mattr(tokens);
  const linkers = tokens.filter((w) => LINKERS.has(w)).length / samples.length;
  const tenses = new Set(samples.flatMap((s) => [...tensesIn(s.text)])).size;
  const checked = samples.filter((s) => s.mistakes !== undefined);
  const checkedWords = checked.reduce((n, s) => n + words(s.text).length, 0);
  const errorRate = checkedWords >= 20 ? (checked.reduce((n, s) => n + (s.mistakes ?? 0), 0) / checkedWords) * 100 : null;

  const signals: Signal[] = [
    {
      key: "length",
      label: "Largo de tus frases",
      value: `${perTurn.toFixed(1)} palabras por turno`,
      score: scale(perTurn, [[3, 0], [6, 1], [10, 2], [16, 3], [24, 4], [34, 5]]),
      weight: 0.25,
    },
    {
      key: "variety",
      label: "Variedad de palabras",
      value: `${Math.round(variety * 100)}% distintas`,
      score: scale(variety, [[0.5, 0], [0.6, 1], [0.67, 2], [0.73, 3], [0.79, 4], [0.84, 5]]),
      weight: 0.2,
    },
    {
      key: "linking",
      label: "Conectores (because, when, which…)",
      value: `${linkers.toFixed(1)} por turno`,
      score: scale(linkers, [[0, 0], [0.3, 1], [0.7, 2], [1.2, 3], [1.8, 4], [2.5, 5]]),
      weight: 0.2,
    },
    {
      key: "tenses",
      label: "Tiempos verbales que usas",
      value: `${tenses} de 6`,
      score: scale(tenses, [[1, 0], [2, 1], [3, 2], [4, 3], [5, 4], [6, 5]]),
      weight: 0.1,
    },
  ];
  if (errorRate !== null)
    signals.push({
      key: "accuracy",
      label: "Precisión",
      value: `${errorRate.toFixed(1)} errores cada 100 palabras`,
      score: scale(-errorRate, [[-25, 0], [-15, 1], [-8, 2], [-4, 3], [-1.5, 4], [-0.5, 5]]),
      weight: 0.25,
    });

  const totalWeight = signals.reduce((n, s) => n + s.weight, 0);
  let score = signals.reduce((n, s) => n + s.score * s.weight, 0) / totalWeight;

  // The model's judgment of each turn and session, once there are a few of them: half the say.
  const judged = [...samples.map((s) => s.judged).filter((j): j is Cefr => !!j), ...sessionJudgments].map((j) => CEFR.indexOf(j));
  if (judged.length >= 3) {
    const sorted = [...judged].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)]!;
    signals.push({ key: "judged", label: "Opinión de Flamingo", value: CEFR[median]!, score: median, weight: 0 });
    score = (score + median) / 2;
  }

  score = Math.min(CEFR.length - 1, Math.max(0, score));
  return {
    ...base,
    cefr: CEFR[Math.round(score)]!,
    score,
    confidence: samples.length >= 25 ? "alta" : samples.length >= 10 ? "media" : "baja",
    provisional,
    signals,
  };
}
