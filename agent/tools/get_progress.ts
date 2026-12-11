import { defineTool } from "eve/tools";
import { z } from "zod";
import { learnerOf, progressSummary, readData } from "../lib/store";

export default defineTool({
  description:
    "Get the learner's progress: most frequent mistake categories, recent mistakes and " +
    "vocabulary, practice streak, last session, today's challenge and the current weekly plan. " +
    "Use it at the start of a session, or when planning what to practice.",
  inputSchema: z.object({}),
  async execute(_input, ctx) {
    return progressSummary(await readData(learnerOf(ctx)));
  },
});
