import { defineTool } from "eve/tools";
import { z } from "zod";
import { learnerOf, today, updateData } from "../lib/store";

export default defineTool({
  description: "Save the learner's weekly study plan. It shows on the dashboard.",
  inputSchema: z.object({
    goals: z.array(z.string()).min(1).max(4).describe("2-3 concrete goals for the week."),
    days: z
      .array(
        z.object({
          day: z.string().describe("Monday, Tuesday..."),
          focus: z.string().describe("Grammar point, topic or skill."),
          activity: z.string().describe("A concrete speaking activity, 1 sentence."),
        }),
      )
      .min(1)
      .max(7),
    notes: z.string().describe("Why this plan: what the progress data showed. In Spanish."),
  }),
  async execute(input, ctx) {
    return updateData((data) => {
      data.plans.push({ createdAt: new Date().toISOString(), weekOf: today(), ...input });
      data.plans = data.plans.slice(-12);
      return { saved: true };
    }, learnerOf(ctx));
  },
});
