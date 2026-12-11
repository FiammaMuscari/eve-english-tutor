import { defineDynamic, defineInstructions } from "eve/instructions";
import { deliveries } from "eve/events";
import { isNext, isStart, startTopic } from "../lib/markers";
import { pickPhrase } from "../lib/phrases";
import { isScene, SCENES, type SceneName } from "../lib/scenes";
import { freshTopics } from "../lib/fresh";
import { learnerOf, learningOf, progressSummary, readData, today, type About } from "../lib/store";

const LABELS: Record<string, string> = {
  "verb-tense": "verb tenses",
  "spanish-calque": "literal translations from Spanish",
  "word-choice": "word choice",
  "word-order": "word order",
  grammar: "grammar",
  preposition: "prepositions",
  article: "articles (a, an, the)",
  pronunciation: "pronunciation",
  other: "other details",
};

/** How Flamingo should speak at each CEFR level. */
const STYLE: Record<string, string> = {
  A1: "Very simple: present tense, the 500 most common words, max 8 words per sentence, speak slowly.",
  A2: "Simple: present and past simple, common phrases, short sentences, one idea at a time.",
  B1: "Everyday natural English: mix tenses, some phrasal verbs, ask why/how questions.",
  B2: "Natural fluent English: idioms, conditionals, opinions, follow-up debates.",
  C1: "Rich, native-like English: nuance, humor, advanced vocabulary and idioms.",
  C2: "Fully native: subtle register shifts, wordplay, rare idioms, abstract and complex topics at native speed.",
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
  const kind: TurnKind = isStart(said) ? "opening" : isNext(said) ? "next" : /target "/.test(said) ? "practice" : "chat";
  const session = sessionInfo(ctx.view);
  // A `Say:` attempt in a topic chat stays in that topic: feedback on the phrase, then the scene goes on.
  const scene = session.scene;
  const content = await ctx.memo(`learner-progress:${ctx.turn.id}`, async () =>
    [
      learningOf(ctx) === "es" && SPANISH_MODE,
      await buildContent(kind, scene, session.turns, learnerOf(ctx), learningOf(ctx)),
      scene && sceneNotes(scene),
      learningOf(ctx) === "es" && "Remember: this learner is learning SPANISH. Your whole reply is in Spanish.",
    ].filter(Boolean).join("\n\n"),
  );
  return defineInstructions({ content });
});

/**
 * The topic the learner picked for this session (the latest `[start: <topic>]` message), and how
 * many times they've spoken since: the chat goes deeper into the topic as it goes on.
 */
function sessionInfo(view: Parameters<typeof deliveries>[0]): { scene: SceneName | null; turns: number } {
  let turns = 0;
  for (const d of [...deliveries(view)].reverse()) {
    const text = (d.parts ?? []).map((p) => (p.kind === "text" ? p.text : "")).join(" ").trim();
    if (isStart(text)) {
      const topic = startTopic(text);
      return { scene: isScene(topic) ? topic : null, turns };
    }
    if (text && !isNext(text)) turns++; // "Siguiente" says nothing: it isn't a turn on the topic
  }
  return { scene: null, turns };
}

/** What each topic is about, in a few words, for the live notes. */
const TOPIC: Record<SceneName, string> = {
  health: "health: the doctor, the pharmacy, booking appointments, how they feel",
  "job-interview": "a job interview: their experience, strengths, goals and tough questions",
  "making-friends": "making friends: meeting people, parties, a new coworker, plans together",
  pronunciation: "pronunciation practice",
  restaurant: "food at a restaurant or café: ordering, tastes, special requests, the bill",
  shopping: "shopping: clothes, sizes, prices, returns, asking for help",
  "small-talk": "everyday small talk: weekend, hobbies, series, plans",
  travel: "travel: trips, airports, hotels, directions, problems abroad, dream places",
  work: "work: their job, meetings, colleagues, projects, emails and calls",
};

/**
 * The app used the other way round: an English speaker learning Spanish (the swap on the start
 * screen). The base instructions are written for English learners, so this goes first in the live
 * notes and turns them around. Their progress is a separate one (store.ts, learningOf).
 */
export const SPANISH_MODE = `# REVERSED MODE: THIS LEARNER SPEAKS ENGLISH AND IS LEARNING SPANISH

Everything in your instructions still applies, mirrored: wherever they say "English" read SPANISH,
and wherever they say "Spanish" read ENGLISH. In short:
- Speak ONLY neutral Latin American Spanish ("tú", never "vos", no regional slang): 1 to 3 short
  spoken sentences, no emojis, no markdown. Start simple (short sentences, common words) and adapt.
- Their Spanish mistakes get ONE short fix in Spanish with the natural version
  ("Pequeño ajuste: se dice «tengo veinte años»."), then the chat goes on.
- When they say something in English, they don't know how to say it in Spanish: give the natural
  Spanish and invite them to repeat it ("En español se dice: … ¡Inténtalo!").
- English only for a short clarification when they are completely lost.
- Your tips are for English speakers learning Spanish: ser and estar, gender and agreement, por and
  para, the past tenses, pure vowels, the tapped and rolled r, false friends ("embarazada", "actual").
- When you ask them to repeat a phrase, end with exactly: Say: "la frase en español".
- Every reply ends with a question or a tiny task, in Spanish. Openings too: in Spanish.`;

/**
 * Who they are shapes the chat: a cook gets kitchen English, a developer gets stand-ups and pull
 * requests. Until Flamingo knows, it finds out (one natural question, never a form).
 */
export function worldNotes(about: About): string[] {
  const lines: string[] = [];
  if (about.world)
    lines.push(
      `- Their world: ${about.world}. Make the chat about it whenever it fits: its real situations, its ` +
        "vocabulary, and the everyday slang people in that field use in English. Prefer examples from their " +
        "world over generic ones.",
    );
  if (about.interests.length) lines.push(`- They're into: ${about.interests.join(", ")}. Bring these up now and then.`);
  return lines;
}

/** The opening's angle: their world or interests some of the time, and finding out what they do when unknown. */
export function openingAngle(about: About, roll = Math.random()) {
  if (!about.world && roll < 0.4) return "a friendly question about what they do: their work or what they study (you don't know yet)";
  if (about.world && roll < 0.35) return `a question from their world (${about.world}): something concrete from a normal day there`;
  if (about.interests.length && roll > 0.75) return `a question about something they're into: ${pick(about.interests)}`;
  return pick(ANGLES);
}

/**
 * Repeated mistakes: once they've had the answer several times, hearing it again teaches little.
 * Being prompted to fix it themselves does (docs/RESEARCH.md, "Corrective feedback").
 */
export function selfRepair(top: { category: string; count: number }[]) {
  const repeated = top.find((c) => c.count >= 3 && LABELS[c.category] && c.category !== "other" && c.category !== "pronunciation");
  if (!repeated) return null;
  return (
    `- Exception for ${LABELS[repeated.category]} (they've made that kind of mistake ${repeated.count} times and already ` +
    "heard the answer): when their last message has one, don't give the fix. In one short sentence, ask them to " +
    'try that part again, with a hint of what to change (like "Almost! Can you say that again in the past?", in your own words), ' +
    "and make that your only question this turn. If they get it right next time, praise it; if not, give the fix."
  );
}

/** Every chat turn: a clear sentence can still be wrong, and the fix comes before the move. */
export const FIX_FIRST =
  "- Before your move: if their last message has a mistake (word order, tense, a Spanish-style phrase), " +
  'start with a one-sentence fix that gives the natural version ("Quick fix: I don\'t like mountains that much."), ' +
  "then do your move. Their message being clear is no reason to skip it.";

/** How far into the topic to go, by how long you've been talking about it. */
export function depth(turns: number) {
  if (turns <= 2)
    return "warm up: concrete, easy lines (in a role-play, the simple first steps of the scene; otherwise what, where, when, who with)";
  if (turns <= 5) return "go deeper: ask for details, a real story or example from their life, how it felt and why";
  return (
    'go deep: opinions, comparisons, "what would you do if…" hypotheticals, a small role-play or a friendly debate, ' +
    "and the more advanced vocabulary of this topic at their level"
  );
}

/**
 * The scene's skill, already in the prompt. Loading it with a tool call would cost one more
 * model call (a few seconds on the free hosted model) before Flamingo can say anything.
 */
function sceneNotes(scene: SceneName) {
  return `# The "${scene}" skill (already loaded: never call eve__skill for it)

${SCENES[scene].content}`;
}

type TurnKind = "opening" | "practice" | "chat" | "next";

async function buildContent(
  kind: TurnKind,
  scene: SceneName | null = null,
  turns = 0,
  learner?: string,
  learning: "en" | "es" = "en",
) {
  const p = progressSummary(await readData(learner));
  const about = p.about;
  const lines: string[] = ["# Learner progress (live data, for you only)"];
  const e = p.english;
  if (learning === "es")
    lines.push("- Their Spanish level isn't measured: start simple and clear, and follow what they show.");
  else if (p.cefr)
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
  lines.push(...worldNotes(about));

  if (kind === "opening") {
    lines.push(
      `- THIS TURN IS AN OPENING. Do exactly one thing: ${openingAngle(about)}. Begin with "${pick(FIRST_WORDS)}". ` +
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
  if (kind === "next") {
    lines.push(
      "- THE LEARNER TAPPED NEXT: they want to move on without answering. Never move on without a sample " +
        'answer: first, in ONE short sentence, show how they could have answered your last line, at their level ' +
        '("You could say: …"). Then the next line on the same topic (in a role-play, the next step of the scene, ' +
        "in character), one step deeper: ONE question or tiny task. Nothing else: no correction (they said " +
        "nothing), no Say:, no tip.",
    );
    if (scene && scene !== "pronunciation") lines.push(`- The topic of this chat: ${TOPIC[scene]}.`);
    return lines.join("\n");
  }
  const repair = selfRepair(p.topCategories);
  if (kind === "practice") {
    lines.push(
      "- THIS TURN IS AN ATTEMPT AT YOUR Say: PHRASE: one short sentence of feedback on that phrase only " +
        "(celebrate, or the one word to fix and how; when the Speech check says one word sounded like another, " +
        "that's the word: say how the two sounds differ). Then carry on the chat with ONE question" +
        (scene && scene !== "pronunciation" ? ` (still on the topic: ${TOPIC[scene]}; in a role-play, stay in character).` : "."),
    );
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
      lines.push(
        p.lastSession.toPractice
          ? `- Last session: talked about ${p.lastSession.topic}; to practice: ${p.lastSession.toPractice}.`
          : `- Last session: ${p.lastSession.topic}.`,
      );
  }
  // Spaced retrieval: what's due today comes back, and THEY have to produce it (review.ts).
  const due = [
    p.review.vocab.length ? `expressions you taught them: ${p.review.vocab.map((v) => `"${v.term}"`).join(", ")}` : "",
    p.review.words.length ? `words they mispronounced: ${p.review.words.join(", ")}` : "",
  ].filter(Boolean);
  if (due.length)
    lines.push(
      `- Due for review today: ${due.join("; ")}. Once in a while (not every turn), ask a question whose natural ` +
        "answer needs ONE of them, so they say it themselves. Never say a due expression first: let them recall it, " +
        "and give it only if they can't.",
    );
  else if (p.hardWords.length)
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
  // A chosen topic: the whole chat stays on it and goes deeper turn by turn. No phrase drills
  // (that's the pronunciation topic) and no jumping to other subjects unless they ask.
  if (scene && scene !== "pronunciation") {
    const topicMoves = [
      "ask a sharp follow-up about one specific detail they just mentioned",
      "share a short opinion or a two-sentence story of your own about this topic, then ask theirs",
      "use one useful expression for this topic naturally in your sentence (no drill, no Say:), then ask a question that invites them to use it too",
      "set up a tiny real-life situation from this topic and play your part in it, so they answer in character (in a role-play, move the scene one step on)",
      "ask a why or how question that makes them explain or give an example",
    ];
    lines.push(
      `- The topic of this chat: ${TOPIC[scene]}${
        about.world && (scene === "work" || scene === "job-interview")
          ? `. Their real field is ${about.world}: set every situation there, with that job's vocabulary (not a generic office)`
          : ""
      }. Stay on it the whole time and go deeper instead of switching; ` +
        "change topic only if they ask. Build every reply on what they just said.",
      `- Depth now (they've spoken ${turns} time${turns === 1 ? "" : "s"} on this topic): ${depth(turns)}.`,
      `- Your move this turn (unless they asked something you must answer first): ${pick(topicMoves)}.`,
      FIX_FIRST,
      ...(repair ? [repair] : []),
      "- Depth comes from your questions, never from longer answers: still 1 to 3 short sentences, " +
        "explanations in a few words, and any tip small (one short sentence).",
    );
    return lines.join("\n");
  }
  const moves = [
    "ask a sharp follow-up question about exactly what they just said",
    learning === "es"
      ? 'teach one natural, everyday Spanish expression in one sentence and ask them to say it, ending your reply with: Say: "<that expression>"'
      : `teach this phrase${phrase.meaning ? ` (${phrase.meaning})` : ""} in one sentence and ask them to say it, ending your reply with: Say: "${phrase.text}"`,
    "ask about a deeper side of what you're talking about: their experience, a story, or what they'd change",
    turns >= 4
      ? "if the subject has run its course, move to a related new one you choose yourself"
      : "ask a sharp follow-up question about exactly what they just said",
    "share a short opinion or a two-sentence mini story of your own, then ask theirs",
    "ask a quick this-or-that question",
    "react with a natural native-speaker expression, then ask a why or how question",
  ];
  // Their world gets its own moves (and more of them, so the chat keeps coming back to it).
  if (about.world)
    moves.push(
      `teach one real expression or piece of slang people in their field (${about.world}) use on the job, with its meaning in a few words, then ask a question that lets them use it`,
      `ask about a concrete situation from their work or studies (${about.world}): a busy day, a problem they solved, a teammate or a customer`,
      `set up a ten-second scene from their world (${about.world}) and play the other person, so they answer like they would at work`,
    );
  else if (turns >= 1) moves.push("ask what they do, work or studies (you don't know yet), in one natural question", "ask what they do, work or studies (you don't know yet), in one natural question");
  if (about.interests.length) moves.push(`bring up one of their interests (${pick(about.interests)}) with a specific question`);
  const trending = freshTopics(today());
  if (trending.length)
    moves.push(
      `mention, in one sentence, something people are talking about right now (pick one: ${trending.join("; ")}) and ask if they've seen or heard of it; if it's not their thing, ask what they're into instead`,
    );
  lines.push(
    `- Your move this turn (unless they asked something you must answer first): ${moves[Math.floor(Math.random() * moves.length)]}.`,
    FIX_FIRST,
    ...(repair ? [repair] : []),
  );
  return lines.join("\n");
}
