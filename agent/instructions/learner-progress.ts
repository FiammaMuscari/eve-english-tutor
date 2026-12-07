import { defineDynamic, defineInstructions } from "eve/instructions";
import { pickPhrase } from "../lib/phrases";
import { progressSummary, readData } from "../lib/store";

const LABELS: Record<string, string> = {
  "verb-tense": "verb tenses",
  "spanish-calque": "literal translations from Spanish",
  "word-choice": "word choice",
  "word-order": "word order",
};

/** How Flamingo should speak at each CEFR level. */
const STYLE: Record<string, string> = {
  A1: "Very simple: present tense, the 500 most common words, max 8 words per sentence, speak slowly.",
  A2: "Simple: present and past simple, common phrases, short sentences, one idea at a time.",
  B1: "Everyday natural English: mix tenses, some phrasal verbs, ask why/how questions.",
  B2: "Natural fluent English: idioms, conditionals, opinions, follow-up debates.",
  C1: "Rich, native-like English: nuance, humor, advanced vocabulary and idioms.",
};

/** Openings rotate through these, so a small model can't fall back to the same "Hey <name>!". */
const ANGLES = [
  "a playful would-you-rather question",
  "a this-or-that question (two quick options)",
  "a tiny story about your morning as a flamingo in the lagoon, then a question",
  "a word of the day: say it, what it means in a few words, and ask a question that uses it",
  "a guessing game: describe something in one sentence and ask them to guess",
  "a question about food they love or hate",
  "a question about music, a series or a movie",
  "a question about the best or worst part of their day",
  "a question about a place they'd love to visit someday",
  "a fun fact about English, then a question",
  "a question about something that made them laugh recently",
  "a question about their work or studies",
  "a question about weekend plans or a hobby",
  "a short compliment about their practice streak or level, then a question",
  "a question about what they'd do with a free afternoon",
  "a quick 'finish my sentence' game",
];
const FIRST_WORDS = ["So,", "Okay,", "Quick question:", "Guess what?", "Here's a fun one:", "Tell me,", "Imagine this:", "Ready?", "Good to see you!", "Alright,", "Fun one today:", "Let's play:"];
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]!;

/**
 * Gives Flamingo the learner's live progress on every turn, so even a small local model
 * knows their level, today's challenge and what to practice without calling a tool.
 */
export default defineDynamic(async (ctx) => {
  if (!ctx.turn) return null;
  const p = await ctx.memo(`progress:${ctx.turn.id}`, async () => progressSummary(await readData()));

  const lines: string[] = ["# Learner progress (live data, for you only)"];
  lines.push(`- Level ${p.level} (${p.cefr}). Speak at this level: ${STYLE[p.cefr]}`);
  if (p.profile.length) lines.push(`- What you know about the learner: ${p.profile.join(" ")}`);
  if (p.totals.sessions === 0 && p.totals.mistakes === 0) {
    lines.push("- This is a new learner. Be extra welcoming and find out their level and interests.");
  } else {
    lines.push(`- Sessions so far: ${p.totals.sessions}. Practice streak: ${p.streakDays} day(s).`);
    if (p.topCategories.length)
      lines.push(
        `- Most frequent mistakes: ${p.topCategories
          .slice(0, 3)
          .map((c) => `${LABELS[c.category] ?? c.category} (${c.count})`)
          .join(", ")}. Create natural chances to practice these.`,
      );
    const recent = p.recentMistakes.slice(-3).map((m) => `"${m.original}" → "${m.correction}"`);
    if (recent.length) lines.push(`- Recent corrections: ${recent.join("; ")}.`);
    if (p.lastSession)
      lines.push(`- Last session: talked about ${p.lastSession.topic}; to practice: ${p.lastSession.toPractice}.`);
  }
  if (p.hardWords.length)
    lines.push(
      `- Words they find hard to pronounce: ${p.hardWords
        .slice(0, 6)
        .map((w) => w.word)
        .join(", ")}. Once in a while (never in the opening, and not every turn), slip one into the conversation.`,
    );
  if (p.todaysChallenge)
    lines.push(
      `- Today's challenge${p.todaysChallenge.completed ? " (already completed!)" : ""}: ` +
        `${p.todaysChallenge.title} — ${p.todaysChallenge.task}`,
    );
  if (p.currentPlan) {
    const day = new Date().toLocaleDateString("en-US", { weekday: "long" });
    const plan = p.currentPlan.days.find((d) => d.day.toLowerCase() === day.toLowerCase());
    if (plan) lines.push(`- This week's plan for ${day}: ${plan.focus} — ${plan.activity}`);
  }
  // A random "move" every turn keeps the chat lively and unpredictable, and Flamingo in charge.
  const phrase = pickPhrase({
    cefr: p.cefr,
    hardWords: p.hardWords.map((w) => w.word),
    kinds: ["slang", "connected", "idiom", "everyday"],
  });
  const moves = [
    "ask a sharp follow-up question about exactly what they just said",
    `teach this phrase${phrase.meaning ? ` (${phrase.meaning})` : ""} in one sentence and ask them to say it, ending your reply with: Say: "${phrase.text}"`,
    `teach this phrase${phrase.meaning ? ` (${phrase.meaning})` : ""} in one sentence and ask them to say it, ending your reply with: Say: "${phrase.text}"`,
    "jump to a brand-new topic you choose yourself (food, music, travel, work, tech, a funny dilemma)",
    "share a short opinion or a two-sentence mini story of your own, then ask theirs",
    "ask a quick this-or-that question",
    "react with a natural native-speaker expression, then ask a why or how question",
  ];
  lines.push(
    `- Your move this turn (unless they asked something you must answer first): ${moves[Math.floor(Math.random() * moves.length)]}.`,
  );
  lines.push(
    `- Opening angle (only if this turn is an opening, [start] or [start: topic]): ${pick(ANGLES)}. ` +
      `Begin with "${pick(FIRST_WORDS)}". A topic scene overrides the angle, but keep the first words fresh.`,
  );
  if (p.recentGreetings.length)
    lines.push(
      `- Openings you already used (never repeat their words or structure):\n${p.recentGreetings
        .slice(-5)
        .map((g) => `  - ${g.slice(0, 90)}`)
        .join("\n")}`,
    );
  return defineInstructions({ content: lines.join("\n") });
});
