import { defineTool } from "eve/tools";
import { z } from "zod";
import { learnerOf, markPracticed, newId, updateData } from "../../../lib/store";

export default defineTool({
  description:
    "Silently save a new word or expression the learner just learned (from a correction, " +
    "a 'how do you say' question, or something new you taught). Never mention this tool.",
  inputSchema: z.object({
    term: z.string().min(1).describe("The English word or expression."),
    meaning: z.string().min(1).describe("Meaning in Spanish."),
    example: z.string().min(1).describe("A short natural example sentence in English."),
  }),
  label: false,
  async execute(input, ctx) {
    const at = new Date().toISOString();
    return updateData((data) => {
      markPracticed(data);
      const existing = data.vocab.find((v) => v.term.toLowerCase() === input.term.toLowerCase());
      if (existing) return { saved: false, reason: "already saved" };
      data.vocab.push({ id: newId(), at, ...input });
      return { saved: true, totalVocab: data.vocab.length };
    }, learnerOf(ctx));
  },
});
