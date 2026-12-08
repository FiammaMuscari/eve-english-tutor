import { defineDynamic, defineInstructions } from "eve/instructions";
import { deliveries } from "eve/events";
import { isStart, startTopic } from "../lib/markers";
import { pickPhrase } from "../lib/phrases";
import { isScene, SCENES, type SceneName } from "../lib/scenes";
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
// No question marks here: the opening must hold exactly one question, the one at the end.
const FIRST_WORDS = ["So,", "Okay,", "Quick question:", "Here's a fun one:", "Tell me,", "Imagine this:", "Picture this:", "Good to see you!", "Alright,", "Fun one today:", "Let's play:"];
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]!;

/**
 * Gives Flamingo the learner's live progress on every turn, so even a small local model
 * knows their level, today's challenge and what to practice without calling a tool.
 */
export default defineDynamic(async (ctx) => {
  if (!ctx.turn) return null;
  // This runs before every model call of a turn. Everything (the data read AND the random picks)
  // is memoized per turn, so the prompt stays identical across the turn's calls: steady
  // instructions, and Ollama can reuse its prompt cache instead of reprocessing it each time.
  // What kind of turn this is decides which notes the model sees: a small model mixes in whatever
  // it's shown, so an opening gets only the opening notes (no drills, hard words or corrections).
  const said = ctx.turn.input.map((part) => (part.kind === "text" ? part.text : "")).join(" ").trim();
  const kind: TurnKind = isStart(said) ? "opening" : /target "/.test(said) ? "practice" : "chat";
  const scene = kind === "practice" ? "pronunciation" : sessionScene(ctx.view);  const content = await ctx.memo(`learner-progress:${ctx.turn.id}`, async () =>
    [await buildContent(kind), scene && sceneNotes(scene)].filter(Boolean).join("\n\n"),
  );
  return defineInstructions({ content });
});

/** The topic the learner picked for this session: the latest `[start: <topic>]` message. */
function sessionScene(view: Parameters<typeof deliveries>[0]): SceneName | null {
  for (const d of [...deliveries(view)].reverse()) {
    const text = (d.parts ?? []).map((p) => (p.kind === "text" ? p.text : "")).join(" ").trim();
    if (isStart(text)) {
      const topic = startTopic(text);
      return isScene(topic) ? topic : null;
    }
  }
  return null;
}

/**
 * The scene's skill, already in the prompt. Loading it with a tool call would cost one more
 * model call (a few seconds on the free hosted model) before Flamingo can say anything.
 */
function sceneNotes(scene: SceneName) {
  return `# The "${scene}" skill (already loaded: never call eve__skill for it)

${SCENES[scene].content}`;
}

type TurnKind = "opening" | "practice" | "chat";

async function buildContent(kind: TurnKind) {
  const p = progressSummary(await readData());
  const lines: string[] = ["# Learner progress (live data, for you only)"];
  const e = p.english;
  if (p.cefr)
    lines.push(
      `- Their English is about ${p.cefr} (measured from ${e.samples} things they said, confidence ${e.confidence}). ` +
        `Speak at this level: ${STYLE[p.cefr]} If they clearly show more or less, follow what they show.`,
    );
  else
    lines.push(
      "- Their English level isn't measured yet. Start with clear, natural, simple English (A2-B1) and adapt " +
        "to what they show. Invite them to talk in full sentences: that's how the level gets measured.",
    );
  if (p.profile.length) lines.push(`- What you know about the learner: ${p.profile.join(" ")}`);

  if (kind === "opening") {
    lines.push(
      `- THIS TURN IS AN OPENING. Do exactly one thing: ${pick(ANGLES)}. Begin with "${pick(FIRST_WORDS)}". ` +
        "One or two short sentences ending with ONE easy question. No tips, no Say:, nothing to repeat, " +
        "no word lessons, and don't use their name. " +
        "A topic scene overrides the angle, but keep the first words fresh.",
    );
    if (p.recentGreetings.length)
      lines.push(
        `- Openings you already used (never repeat their words or structure):\n${p.recentGreetings
          .slice(-5)
          .map((g) => `  - ${g.slice(0, 90)}`)
          .join("\n")}`,
      );
    return lines.join("\n");
  }
  if (kind === "practice") {
    lines.push("- THIS TURN IS A PRACTICE ATTEMPT: give feedback on the target phrase only, as the pronunciation rules say.");
    return lines.join("\n");
  }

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
        .join(", ")}. Once in a while (not every turn), use one naturally in your own sentence; never as a drill out of nowhere.`,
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
  return lines.join("\n");
}
