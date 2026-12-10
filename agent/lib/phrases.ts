/**
 * Phrases for pronunciation practice and for Flamingo to slip into conversation: the real,
 * modern English an advanced listening teacher would pick — connected speech, current slang,
 * idioms and a few tongue twisters. Picked at random, weighted to the learner's level and to
 * the sounds they keep missing, so sessions never repeat the same script.
 */
import { soundTips } from "./sounds";

export type Phrase = {
  text: string;
  level: "A" | "B" | "C";
  kind: "everyday" | "connected" | "slang" | "idiom" | "twister";
  /** For slang and idioms: what it means, in neutral Spanish. */
  meaning?: string;
};

export const PHRASES: Phrase[] = [
  // Everyday, easy
  { text: "I think it's three o'clock.", level: "A", kind: "everyday" },
  { text: "Can I have a glass of water, please?", level: "A", kind: "everyday" },
  { text: "This is my favorite song.", level: "A", kind: "everyday" },
  { text: "I usually walk to work.", level: "A", kind: "everyday" },
  { text: "She lives in a very big house.", level: "A", kind: "everyday" },
  { text: "We watched a movie last night.", level: "A", kind: "everyday" },
  { text: "Thanks so much, that's really kind.", level: "A", kind: "everyday" },
  { text: "Have a good weekend!", level: "A", kind: "everyday" },
  { text: "I'm thirsty, let's get something to drink.", level: "A", kind: "everyday" },
  { text: "My brother works in a hospital.", level: "A", kind: "everyday" },
  // Connected speech: how people really talk
  { text: "I'm gonna grab a coffee, wanna come?", level: "B", kind: "connected" },
  { text: "What do you wanna do this weekend?", level: "B", kind: "connected" },
  { text: "I kinda like it, but I'm not sure.", level: "B", kind: "connected" },
  { text: "Did you eat yet? I'm starving.", level: "B", kind: "connected" },
  { text: "Lemme think about it and get back to you.", level: "B", kind: "connected" },
  { text: "I shoulda called you earlier, my bad.", level: "B", kind: "connected" },
  { text: "Whatcha up to later?", level: "B", kind: "connected" },
  { text: "I dunno, it depends on the weather.", level: "B", kind: "connected" },
  { text: "Gotta go, talk to you later!", level: "B", kind: "connected" },
  { text: "Where'd you put the keys?", level: "B", kind: "connected" },
  { text: "It's not that big of a deal, honestly.", level: "B", kind: "connected" },
  { text: "I've been working on it all week.", level: "B", kind: "connected" },
  { text: "That's the thing, though.", level: "B", kind: "connected" },
  { text: "I worked late, so I skipped the gym.", level: "B", kind: "connected" },
  { text: "She wanted to visit her grandparents.", level: "B", kind: "connected" },
  // Modern slang (2020s)
  { text: "No cap, this is the best pizza in town.", level: "B", kind: "slang", meaning: "no cap = en serio, sin mentir" },
  { text: "I'm lowkey obsessed with this show.", level: "B", kind: "slang", meaning: "lowkey = un poco, en secreto" },
  { text: "That song lives rent free in my head.", level: "C", kind: "slang", meaning: "rent free = no puedo dejar de pensar en eso" },
  { text: "Honestly, the movie was kind of mid.", level: "B", kind: "slang", meaning: "mid = mediocre, nada especial" },
  { text: "Say less, I'll be there at eight.", level: "B", kind: "slang", meaning: "say less = entendido, no hace falta decir más" },
  { text: "You need to touch grass, my friend.", level: "C", kind: "slang", meaning: "touch grass = desconéctate de internet y sal" },
  { text: "That outfit is giving main character energy.", level: "C", kind: "slang", meaning: "main character energy = actitud de protagonista" },
  { text: "He chewed with his mouth open, instant ick.", level: "C", kind: "slang", meaning: "the ick = algo que te quita las ganas de golpe" },
  { text: "Bet, see you there.", level: "B", kind: "slang", meaning: "bet = listo, de acuerdo" },
  { text: "She absolutely ate that presentation.", level: "C", kind: "slang", meaning: "ate = lo hizo increíble" },
  { text: "This weather hits different in the morning.", level: "B", kind: "slang", meaning: "hits different = se siente especial" },
  { text: "I'm not gonna lie, I was shook.", level: "C", kind: "slang", meaning: "shook = impactado, en shock" },
  { text: "That's such a vibe.", level: "A", kind: "slang", meaning: "a vibe = un buen ambiente o estilo" },
  { text: "Spill the tea, what happened?", level: "B", kind: "slang", meaning: "spill the tea = cuéntame el chisme" },
  { text: "It's giving nineties, I love it.", level: "C", kind: "slang", meaning: "it's giving = tiene la onda de" },
  { text: "My bad, I totally forgot.", level: "A", kind: "slang", meaning: "my bad = perdón, fue mi culpa" },
  // Idioms people really use
  { text: "Let's call it a day.", level: "B", kind: "idiom", meaning: "terminemos por hoy" },
  { text: "It's a piece of cake.", level: "A", kind: "idiom", meaning: "es facilísimo" },
  { text: "I'm on the fence about it.", level: "B", kind: "idiom", meaning: "estoy indeciso" },
  { text: "Let's play it by ear.", level: "B", kind: "idiom", meaning: "vamos viendo sobre la marcha" },
  { text: "That costs an arm and a leg.", level: "B", kind: "idiom", meaning: "cuesta carísimo" },
  { text: "I'll keep you in the loop.", level: "B", kind: "idiom", meaning: "te mantengo al tanto" },
  { text: "Break a leg tomorrow!", level: "B", kind: "idiom", meaning: "¡mucha suerte mañana!" },
  { text: "We're on the same page.", level: "B", kind: "idiom", meaning: "estamos de acuerdo, pensamos igual" },
  { text: "Let's touch base next week.", level: "C", kind: "idiom", meaning: "hablemos la semana que viene" },
  { text: "I'm swamped with work right now.", level: "C", kind: "idiom", meaning: "tengo muchísimo trabajo" },
  // Sound drills (fun, short)
  { text: "Three thin thinkers thinking thick thoughts.", level: "C", kind: "twister" },
  { text: "Very well, I'll visit the village.", level: "B", kind: "twister" },
  { text: "She sells seashells by the seashore.", level: "B", kind: "twister" },
  { text: "Harry's happy hamster hides in the house.", level: "B", kind: "twister" },
  { text: "Sit in the seat, don't eat the sheet.", level: "B", kind: "twister" },
  { text: "Six students study Spanish in school.", level: "B", kind: "twister" },
  { text: "Which wristwatches are Swiss wristwatches?", level: "C", kind: "twister" },
  { text: "I worked, played and wanted to rest.", level: "B", kind: "twister" },
  { text: "The weather's better than they thought.", level: "C", kind: "twister" },
  { text: "Red lorry, yellow lorry.", level: "C", kind: "twister" },
  // Minimal pairs: one sound apart, so the sound is what you practice
  { text: "The ship is full of sheep.", level: "A", kind: "twister" },
  { text: "I live here, but I leave at six.", level: "A", kind: "twister" },
  { text: "My best vest is very big.", level: "A", kind: "twister" },
  { text: "She chose cheap shoes at the shop.", level: "B", kind: "twister" },
  { text: "The cat cut the cup in the cot.", level: "B", kind: "twister" },
  { text: "Yes, the yellow jet is just for you.", level: "B", kind: "twister" },
  { text: "He asked, I answered, and we laughed.", level: "B", kind: "twister" },
  { text: "The prize has a price, and it's a nice surprise.", level: "C", kind: "twister" },
];

const LEVELS = { A1: ["A"], A2: ["A", "B"], B1: ["A", "B"], B2: ["B", "C"], C1: ["B", "C"], C2: ["C"] } as const;

/** The sound groups a phrase exercises (the first words of each sound tip). */
const soundsOf = (text: string) =>
  new Set(
    text
      .split(/\s+/)
      .flatMap((w) => soundTips(w))
      .map((t) => t.split(":")[0]!),
  );

/**
 * A random phrase for this learner: at their level, not used recently, and — half of the
 * time — sharing a sound with a word they keep missing.
 */
export function pickPhrase(opts: { cefr: string | null; hardWords: string[]; recent?: string[]; kinds?: Phrase["kind"][] }) {
  const levels: readonly string[] = LEVELS[(opts.cefr ?? "") as keyof typeof LEVELS] ?? ["A", "B"];
  const recent = new Set(opts.recent ?? []);
  let pool = PHRASES.filter(
    (p) => levels.includes(p.level) && !recent.has(p.text) && (!opts.kinds || opts.kinds.includes(p.kind)),
  );
  if (!pool.length) pool = PHRASES.filter((p) => !recent.has(p.text));
  const hardSounds = new Set(opts.hardWords.flatMap((w) => soundTips(w)).map((t) => t.split(":")[0]!));
  if (hardSounds.size && Math.random() < 0.5) {
    const focused = pool.filter((p) => [...soundsOf(p.text)].some((s) => hardSounds.has(s)));
    if (focused.length) pool = focused;
  }
  return pool[Math.floor(Math.random() * pool.length)]!;
}
