import { defineTool } from "eve/tools";
import { z } from "zod";
import { learnerOf, markPracticed, newId, updateData } from "../lib/store";

export default defineTool({
  description:
    "Save a short summary when the learner ends the conversation (says bye, has to go, etc.). " +
    "Call it once, right before your goodbye recap.",
  inputSchema: z.object({
    topic: z.string().describe("What you talked about."),
    didWell: z.string().describe("One specific thing the learner did well."),
    toPractice: z.string().describe("The most important thing to practice next."),
    newExpression: z.string().describe("One new word or expression from today."),
    estimatedLevel: z
      .enum(["A1", "A2", "B1", "B2", "C1", "C2"])
      .optional()
      .describe("Your estimate of the learner's CEFR speaking level."),
  }),
  async execute(input, ctx) {
    const at = new Date().toISOString();
    return updateData((data) => {
      markPracticed(data);
      data.sessions.push({ id: newId(), at, ...input });
      return { saved: true, sessions: data.sessions.length };
    }, learnerOf(ctx));
  },
});
