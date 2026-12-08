/**
 * When is the learner done talking? Hands-free sends their turn after a pause, and the pause
 * depends on what they said so far: people stop to think, especially in a new language.
 */

/** Words that leave a sentence hanging: "I went there because…", "with my…", "um…". */
const UNFINISHED =
  /\b(and|but|or|so|because|cause|if|when|while|that|which|who|where|the|a|an|to|of|in|on|at|for|with|from|about|my|your|his|her|our|their|is|are|was|were|i|i'm|um+|uh+|er+|hmm+|like|then|also|maybe|think|really|very)$/i;

/** Milliseconds of no new words before the turn is sent. */
export function turnPause(text: string, practice = false): number {
  const t = text.trim().replace(/[.,!?…]+$/, "");
  if (!t) return Infinity;
  // Practice: the phrase is short and known; no need to wait long.
  if (practice) return 1400;
  // A sentence left hanging: they're still thinking.
  if (UNFINISHED.test(t)) return 3600;
  // A short start ("Yes", "I think so") often goes on: a bit more room.
  if (t.split(/\s+/).length < 4) return 2600;
  return 2200;
}

/** Hands-free closes the mic after this long with nothing said at all. */
export const SILENCE_CLOSE_MS = 15_000;
