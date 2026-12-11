/**
 * The model as Flamingo's ear, for pronunciation practice on the deployed app. A phone's own
 * speech recognizer is built to guess what you meant: with a learner's accent it writes other
 * words, and it loses the first ones while it starts. Here the app records the phrase and the
 * model (Gemini hears audio) writes down what was actually said, word for word.
 *
 * Free like the rest: one short call per attempt, on the same model as the chat.
 */
import { listeningModel, quickCall } from "./model";

const SYSTEM = [
  "You transcribe a short recording of a Spanish speaker practicing English.",
  "Write exactly the English words you hear, in order, in lowercase, with no punctuation.",
  "Never correct, complete, translate or improve what was said: if a word sounds like another word (\"sheep\" for \"ship\", \"berry\" for \"very\"), write the word it sounded like.",
  "If a word is cut off or missing, leave it out. If nothing intelligible is said, answer with exactly: (nothing)",
  "Answer with the transcript only.",
].join(" ");

/** The same ear, the other way round: an English speaker practicing Spanish. */
const SYSTEM_ES = [
  "You transcribe a short recording of an English speaker practicing Spanish.",
  "Write exactly the Spanish words you hear, in order, in lowercase, with their accents and with no punctuation.",
  "Never correct, complete, translate or improve what was said: if a word sounds like another Spanish word (\"pero\" for \"perro\", \"ano\" for \"año\", \"hablo\" for \"habló\"), write the word it sounded like.",
  "If a word is cut off or missing, leave it out. If nothing intelligible is said, answer with exactly: (nothing)",
  "Answer with the transcript only.",
].join(" ");

/** What an answer from the model says was heard: plain words, or "" for nothing. */
export function cleanTranscript(raw: string) {
  const text = raw
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .replace(/^\s*(transcript|transcription)\s*:\s*/i, "")
    .replace(/["“”«»*_`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text || /^\(?\s*(nothing|silence|inaudible|no speech)[^)]*\)?\.?$/i.test(text)) return "";
  return text.slice(0, 300);
}

/**
 * The phrase they're trying to say, as a hint. Without it the model, like any recognizer, turns
 * slang and reductions said correctly into other words ("dunno" → "do not", "spill the tea" →
 * "still the key"): the learner is told they were wrong when they weren't.
 */
export function hint(target?: string) {
  const phrase = (target ?? "").replace(/[\r\n"«»]/g, " ").trim().slice(0, 200);
  if (!phrase) return "Transcribe this recording.";
  return (
    `The learner is trying to say: «${phrase}». Use the phrase only to recognize its words through a foreign accent: ` +
    "when what you hear matches a word of the phrase, write that word as the phrase spells it (slang, reductions like dunno or gonna, and accents included). " +
    "Write a different word only when it clearly sounded like a different word, and leave out the words they did not say. " +
    "Never fill in the phrase for them. Transcribe this recording."
  );
}

export async function transcribeRecording(
  audio: Uint8Array,
  mediaType: string,
  target?: string,
  lang: "en" | "es" = "en",
  signal?: AbortSignal,
): Promise<string> {
  const { generateText } = await import("ai");
  const { text } = await generateText({
    model: listeningModel(),
    ...quickCall(120, 15_000, signal),
    temperature: 0,
    system: lang === "es" ? SYSTEM_ES : SYSTEM,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: hint(target) },
          { type: "file", data: audio, mediaType },
        ],
      },
    ],
  });
  return cleanTranscript(text);
}

/** How each word of the phrase came out, as a teacher listening would judge it. */
export type WordVerdict = {
  /** good: clear. unsure: understandable but off. bad: a different sound or word. missing: not said. */
  verdict: "good" | "unsure" | "bad" | "missing";
  /** For a bad word: the word it sounded like, when it sounded like one. */
  heardAs?: string;
  /** For an unsure or bad word: what to change, one short sentence in the learner's own language. */
  tip?: string;
};

/**
 * Pronunciation practice, Duolingo-style: not "what words did you say" but "how did each word of
 * the phrase sound". The model listens to the recording and judges every word of the phrase in
 * order, leniently: an accent is fine, only a sound that would confuse a listener counts as bad.
 * Null when its answer doesn't fit the phrase (the app falls back to plain transcription).
 */
export async function assessRecording(
  audio: Uint8Array,
  mediaType: string,
  words: string[],
  lang: "en" | "es" = "en",
  signal?: AbortSignal,
): Promise<{ text: string; words: WordVerdict[] } | null> {
  const { generateText, Output } = await import("ai");
  const { z } = await import("zod");
  const schema = z.object({
    heard: z.string().describe("What was actually said, word for word, lowercase, no punctuation."),
    words: z
      .array(
        z.object({
          word: z.string().describe("The phrase's word, exactly as given."),
          verdict: z.enum(["good", "unsure", "bad", "missing"]),
          heardAs: z.string().describe("For bad: the word it sounded like, or empty."),
          tip: z.string().describe("For unsure or bad: one short sentence on how to say it; empty otherwise."),
        }),
      )
      .describe("One entry per word of the phrase, in the same order."),
  });
  const learner = lang === "es" ? "an English speaker practicing Spanish" : "a Spanish speaker practicing English";
  const tipLanguage = lang === "es" ? "English" : "neutral Latin American Spanish (tú, no regional slang)";
  const { output } = await generateText({
    model: listeningModel(),
    ...quickCall(900, 15_000, signal),
    temperature: 0,
    output: Output.object({ schema }),
    system: [
      `You are a kind, experienced pronunciation teacher listening to ${learner}.`,
      "Judge EACH word of the phrase, in order, by how it sounded in the recording:",
      "good = clearly that word (a foreign accent is fine);",
      "unsure = understandable but a sound was noticeably off;",
      "bad = it sounded like a different word, or a key sound was wrong enough to confuse a listener;",
      "missing = not said.",
      "Be lenient like a good teacher: most words of a decent attempt are good. Slang and reductions said the natural way (dunno, gonna) are good.",
      `Tips are for unsure and bad words only: one short, concrete sentence in ${tipLanguage} about the mouth (tongue, lips, vowel length, stress).`,
      "Judge only what you hear: never assume a word was said right because it is in the phrase.",
    ].join(" "),
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: `The phrase, word by word: ${JSON.stringify(words)}. Judge the recording.` },
          { type: "file", data: audio, mediaType },
        ],
      },
    ],
  });
  if (!output || output.words.length !== words.length) return null;
  return {
    text: cleanTranscript(output.heard),
    words: output.words.map((w) => ({
      verdict: w.verdict,
      ...(w.heardAs?.trim() ? { heardAs: w.heardAs.trim().toLowerCase().slice(0, 40) } : {}),
      ...(w.tip?.trim() && w.verdict !== "good" && w.verdict !== "missing" ? { tip: w.tip.trim().slice(0, 160) } : {}),
    })),
  };
}
