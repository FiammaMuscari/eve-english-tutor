import { defineAgent } from "eve";
import { flamingoModel } from "../../lib/model";

export default defineAgent({
  description:
    "Pronunciation coach for Spanish speakers. Reads the words the learner mispronounces most " +
    "and returns a short spoken drill (minimal pairs, tongue twisters, target words) with one " +
    "simple mouth tip per sound. Ask it 'create a pronunciation drill'.",
  ...flamingoModel(),
});
