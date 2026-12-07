import { defineAgent } from "eve";
import { coachModel } from "./lib/model";

export default defineAgent({
  description: "Coach: a warm, voice-first English conversation tutor for Spanish speakers.",
  ...coachModel(),
});
