import { defineAgent } from "eve";
import { flamingoModel } from "../../lib/model";

export default defineAgent({
  description:
    "Study planner. Reads the learner's progress and creates the weekly study plan and " +
    "today's speaking challenge. Ask it to 'create the weekly plan' or 'create today's challenge'.",
  ...flamingoModel(),
});
