import { defineTool } from "eve/tools";
import { z } from "zod";
import { learnerOf, today, updateData } from "../lib/store";

export default defineTool({
  description:
    "Mark today's challenge as completed, when the learner clearly achieved it in the conversation.",
  inputSchema: z.object({}),
  async execute(_input, ctx) {
    const date = today();
    return updateData((data) => {
      const c = data.challenges.find((x) => x.date === date);
      if (!c) return { completed: false, reason: "no challenge today" };
      c.completed = true;
      return { completed: true };
    }, learnerOf(ctx));
  },
});
