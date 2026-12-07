import { defineAgent } from "eve";
import { flamingoModel } from "./lib/model";

export default defineAgent({
  description: "Flamingo: a warm, voice-first English conversation tutor for Spanish speakers.",
  ...flamingoModel(),
});
