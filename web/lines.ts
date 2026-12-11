/**
 * The lines Flamingo says that never change, shared by the app and by scripts/make-voice.mjs,
 * which records them once with Kokoro (public/voice/). A recorded line plays at once from the
 * CDN; a line made on the spot takes the server a couple of seconds.
 *
 * No imports here: the script loads this file as it is.
 */

/** Pronunciar: Flamingo speaks first. One short line, then the phrase. */
export const PRACTICE_INTROS = ["Repeat after me.", "Listen and repeat.", "Say it with me.", "Your turn after me."];

/**
 * Phrases the app carries itself, for when the server doesn't answer in time (asleep, a new
 * version going live, no signal): practice starts anyway, it never hangs on an empty screen.
 */
export const LOCAL_PHRASES = [
  "Can I have a glass of water, please?",
  "I usually walk to work.",
  "We watched a movie last night.",
  "Thanks so much, that's really kind.",
  "What do you wanna do this weekend?",
  "I've been working on it all week.",
  "It's not that big of a deal, honestly.",
  "She lives in a very big house.",
  "The ship is full of sheep.",
  "My best vest is very big.",
];

/** A line as the voice gets it: no markdown, quotes or emoji. The recordings are keyed by this. */
export function cleanForSpeech(text: string) {
  return text
    .replace(/[*_`#>"]/g, "")
    .replace(/\p{Extended_Pictographic}️?/gu, "")
    .trim();
}
