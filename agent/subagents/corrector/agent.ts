import { defineAgent } from "eve";
import { flamingoModel } from "../../lib/model";

export default defineAgent({
  description:
    "English error analyst. Send it everything the learner said in this session (verbatim, " +
    "one sentence per line). It finds every mistake, records them with log_mistake and " +
    "save_vocab, and replies with a short report. Use it when the session ends.",
  ...flamingoModel(),
});
