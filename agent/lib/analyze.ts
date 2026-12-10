import { z } from "zod";
import { flamingoModel, quickCall } from "./model";
import { CEFR } from "./proficiency";

export const analysisSchema = z.object({
  mistakes: z
    .array(
      z.object({
        original: z.string().describe("The learner's wrong phrase or sentence, verbatim."),
        correction: z.string().describe("The natural correct English version."),
        category: z.enum([
          "verb-tense",
          "grammar",
          "word-choice",
          "preposition",
          "article",
          "word-order",
          "spanish-calque",
          "pronunciation",
          "other",
        ]),
        explanation: z.string().describe("One short sentence explaining the rule, in neutral Spanish."),
      }),
    )
    .describe("Real mistakes only. Empty if the English was correct."),
  vocab: z
    .array(
      z.object({
        term: z.string().describe("The natural ENGLISH word or expression, exactly as the tutor taught it. Never Spanish, never the learner's wrong version."),
        meaning: z.string().describe("Its meaning in SPANISH (never English)."),
        example: z.string().describe("Short example sentence in English."),
      }),
    )
    .describe("New English expressions the tutor taught in its reply (e.g. after 'how do you say...'). Empty if none."),
  level: z
    .enum([...CEFR, "unclear"])
    .describe(
      "The CEFR level the learner's English in this turn shows (vocabulary, grammar, sentence complexity). " +
        '"unclear" if it is too short or simple to tell.',
    ),
  world: z
    .string()
    .describe(
      "The learner's job, trade or field of work or study, ONLY if they said it in this turn, as a short English " +
        "noun phrase: 'professional kitchen (line cook)', 'software development', 'nursing student'. Empty string otherwise.",
    ),
  interests: z
    .array(z.string())
    .describe(
      "Hobbies and interests the learner said they have in this turn, 1 to 3 English words each: 'football', " +
        "'K-dramas', 'baking'. Empty if none.",
    ),
  facts: z
    .array(z.string())
    .describe(
      "Stable personal facts the LEARNER shared about themselves (name, job, city, goals, hobbies, " +
        "upcoming plans), each as a short English sentence like 'Her name is Ana'. Empty if none.",
    ),
});

export type Analysis = z.infer<typeof analysisSchema>;

const SYSTEM = `You analyze one exchange between an English learner (native Spanish speaker from Latin America) and their tutor.
The learner's text comes from speech recognition: ignore punctuation, capitalization and filler words.

mistakes: the learner's real ENGLISH mistakes only (grammar, verb tense, word choice, prepositions, articles,
word order, literal translations from Spanish). Words or sentences the learner said IN SPANISH are never
mistakes: they are questions like "how do you say...". If the English was correct, return an empty list.

vocab: only expressions the TUTOR explicitly taught as an answer or a correction (for example after
"how do you say..."). Not every phrase the tutor used. term is ALWAYS the correct, natural English the tutor
gave (never the Spanish original, never the learner's wrong sentence); meaning is ALWAYS neutral Spanish (no regional slang).

level: the CEFR level (A1-C2) the learner's English shows in THIS turn: range of vocabulary, grammar
control, sentence length and linking. Judge only what is there; a short answer to a simple question is
not evidence of a low level: say "unclear" then.

world: what they do (job, trade or studies), only when they say it in this turn. Never guess it from the topic.

interests: the hobbies and interests they mention having.

facts: personal facts the learner shared (name, job, goals, interests, plans). Use "they" unless the
learner's own words make their pronouns clear.`;

/** Structured error analysis of one learner turn. Runs on the same free model as Flamingo. */
export async function analyzeTurn(learner: string, tutor: string, signal?: AbortSignal): Promise<Analysis> {
  const { generateText, Output } = await import("ai");
  const { model } = flamingoModel();
  const { output } = await generateText({
    model,
    output: Output.object({ schema: analysisSchema }),
    // "/no_think" turns off qwen3's slow thinking mode; other models ignore it.
    system: `${SYSTEM}\n/no_think`,
    prompt: `LEARNER: ${learner}\n\nTUTOR: ${tutor}`,
    ...quickCall(900, 45_000, signal),
  });
  return output;
}
