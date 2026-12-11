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

export async function transcribeRecording(audio: Uint8Array, mediaType: string, signal?: AbortSignal): Promise<string> {
  const { generateText } = await import("ai");
  const { text } = await generateText({
    model: flamingoModel().model,
    ...quickCall(120, 14_000, signal),
    temperature: 0,
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: "Transcribe this recording." },
          { type: "file", data: audio, mediaType },
        ],
      },
    ],
  });
  return cleanTranscript(text);
}
