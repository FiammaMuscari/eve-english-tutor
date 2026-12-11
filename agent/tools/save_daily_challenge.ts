import { defineTool } from "eve/tools";
import { z } from "zod";
import { learnerOf, today, updateData } from "../lib/store";

export default defineTool({
  description:
    "Save today's speaking mini-challenge for the learner (replaces today's if it exists). " +
    "It shows on the dashboard.",
  inputSchema: z.object({
    title: z.string().describe("Short catchy title, in English."),
    task: z
      .string()
      .describe("What to do in today's conversation, in English, 1-2 sentences."),
    focus: z.string().describe("The skill or mistake category it targets."),
  }),
  async execute(input, ctx) {
    const date = today();
    return updateData((data) => {
      data.challenges = data.challenges.filter((c) => c.date !== date);
      data.challenges.push({ date, completed: false, ...input });
      return { saved: true, date };
    }, learnerOf(ctx));
  },
});
