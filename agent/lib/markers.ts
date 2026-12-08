/**
 * Hidden notes the web app appends to the learner's message. The model reads them;
 * the UI hides them; the progress hook parses them.
 */

/**
 * Sent alone when the learner taps "start": Flamingo must open the conversation.
 * `[start]` is a free chat; `[start: job-interview]` opens a practice scenario.
 */
export const START_RE = /^\[start(?::\s*([\w-]+))?\]$/;
export const isStart = (text: string) => START_RE.test(text.trim());
export const startTopic = (text: string) => START_RE.exec(text.trim())?.[1] ?? null;

/**
 * Sent alone when the learner taps "Siguiente" (or its one-minute clock runs out) in a topic chat:
 * Flamingo gives the solution to the current exercise, then the next one.
 */
export const NEXT_RE = /^\[next\]$/;
export const isNext = (text: string) => NEXT_RE.test(text.trim());

/**
 * `[Speech check: clarity 82%; unclear words: thought (32%), three (40%)]` — how clearly
 * Whisper heard the sentence, and the low-confidence words (likely mispronounced).
 */
export const SPEECH_CHECK = /\[Speech check:([^\]]*)\]/;

/** `[I said this in Spanish. English translation: "..."]` */
export const SPANISH_NOTE = /\[I said this in Spanish[\s\S]*?\]/g;

export function parseUnclear(text: string) {
  const list = /unclear words:\s*(.*)$/.exec(SPEECH_CHECK.exec(text)?.[1] ?? "")?.[1];
  if (!list) return [];
  return list
    .split(",")
    .map((s) => /^\s*(.+?)\s*\((\d+)%\)\s*$/.exec(s))
    .filter((x): x is RegExpExecArray => x !== null)
    .map((x) => ({ word: x[1]!.toLowerCase().replace(/[^a-z'-]/g, ""), confidence: Number(x[2]) / 100 }))
    .filter((w) => w.word.length > 1);
}

/** Overall clarity (0..1) of a spoken sentence, or null when the learner typed. */
export function parseClarity(text: string) {
  const m = /clarity (\d+)%/.exec(SPEECH_CHECK.exec(text)?.[1] ?? "");
  return m ? Number(m[1]) / 100 : null;
}

export function stripNotes(text: string) {
  return text.replace(SPANISH_NOTE, "").replace(SPEECH_CHECK, "").trim();
}
