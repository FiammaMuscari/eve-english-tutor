/**
 * When is the learner done talking? Hands-free sends their turn after a pause, and the pause
 * depends on what they said so far: people stop to think, especially in a new language.
 */

/** Words that leave a sentence hanging: "I went there because…", "with my…", "um…". */
const UNFINISHED =
  /\b(and|but|or|so|because|cause|if|when|while|that|which|who|where|the|a|an|to|of|in|on|at|for|with|from|about|my|your|his|her|our|their|is|are|was|were|i|i'm|um+|uh+|er+|hmm+|like|then|also|maybe|think|really|very)$/i;

const words = (s: string) =>
  s
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z0-9']/g, ""))
    .filter(Boolean);

/**
 * Milliseconds of no new words before the turn is sent. In practice, pass the phrase: the turn
 * ends quickly once its last word is heard, but a pause halfway through (thinking, or a phone
 * recognizer that lags) gets room, so a half-said phrase is never taken as the answer.
 */
export function turnPause(text: string, practice: string | boolean = false): number {
  const t = text.trim().replace(/[.,!?…]+$/, "");
  if (!t) return Infinity;
  if (practice) {
    const last = typeof practice === "string" ? words(practice).at(-1) : undefined;
    return !last || words(t).slice(-3).includes(last) ? 1400 : 3200;
  }
  // A sentence left hanging: they're still thinking.
  if (UNFINISHED.test(t)) return 3600;
  // A short start ("Yes", "I think so") often goes on: a bit more room.
  if (t.split(/\s+/).length < 4) return 2000;
  // A finished thought: answer quickly, a natural turn-taking gap (a hanging one still gets 3.6 s).
  return 1600;
}

/** Hands-free closes the mic after this long with nothing said at all. */
export const SILENCE_CLOSE_MS = 15_000;

/** Topic chats: "Siguiente" moves on by itself after this long without an answer. */
export const NEXT_MS = 60_000;

/**
 * Whether the "Siguiente" clock is ticking. It waits whenever the learner might be busy with
 * the exercise: talking, Flamingo thinking or speaking, a panel open, or a translation still
 * loading ("Traduciendo…"): the exercise never changes under their eyes.
 */
export function nextClockRuns(s: {
  topicChat: boolean;
  hasExercise: boolean;
  mode: "idle" | "listening" | "transcribing" | "thinking" | "speaking";
  panelOpen: boolean;
  translating: boolean;
  hidden: boolean;
}): boolean {
  return s.topicChat && s.hasExercise && s.mode === "idle" && !s.panelOpen && !s.translating && !s.hidden;
}
