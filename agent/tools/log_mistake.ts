import { defineTool } from "eve/tools";
import { z } from "zod";
import { markPracticed, newId, updateData } from "../lib/store";

const mistakeSchema = z.object({
  original: z.string().min(1).describe("What the learner said, verbatim."),
  correction: z.string().min(1).describe("The natural, correct English version."),
  category: z
    .enum([
      "verb-tense",
      "grammar",
      "word-choice",
      "preposition",
      "article",
      "word-order",
      "spanish-calque",
      "pronunciation",
      "other",
    ])
    .describe("spanish-calque = a literal translation from Spanish."),
  explanation: z.string().min(1).describe("One short sentence explaining the rule, in Spanish."),
});

export default defineTool({
  description:
    "Silently record a mistake the learner made, so it shows on the dashboard and can be " +
    "practiced later. Call it for every mistake you correct. Never mention this tool to the learner.",
  inputSchema: z.object({ mistakes: z.array(mistakeSchema).min(1) }),
  label: false,
  async execute({ mistakes }) {
    const at = new Date().toISOString();
    const count = await updateData((data) => {
      markPracticed(data);
      data.mistakes.push(...mistakes.map((m) => ({ id: newId(), at, ...m })));
      return data.mistakes.length;
    });
    return { saved: mistakes.length, totalMistakes: count };
  },
});
