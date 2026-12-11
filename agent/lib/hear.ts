/**
 * The model as Flamingo's ear, for pronunciation practice on the deployed app. A phone's own
 * speech recognizer is built to guess what you meant: with a learner's accent it writes other
 * words, and it loses the first ones while it starts. Here the app records the phrase and the
 * model (Gemini hears audio) writes down what was actually said, word for word.
 *
 * Free like the rest: one short call per attempt, on the same model as the chat.
 */
import { flamingoModel, quickCall } from "./model";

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
    model: flamingoModel().model,
    ...quickCall(120, 14_000, signal),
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
