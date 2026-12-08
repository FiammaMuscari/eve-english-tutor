import { defineAgent } from "eve";
import { flamingoModel } from "./lib/model";

export default defineAgent({
  description: "Flamingo: a warm, voice-first English conversation tutor for Spanish speakers.",
  ...flamingoModel(),
  // Flamingo talks; it never runs shell commands, edits files or browses. Without eve's default
  // bash/file/web tools every prompt is smaller (a faster first word) and no turn wanders off
  // into a tool call. Its own tools in agent/tools/ stay.
  defaultTools: false,
  // Kokoro's speech engine (lib/tts.ts) loads a native ONNX Runtime binary by a relative path,
  // which breaks when bundled: keep these packages as they are in the deployed function.
  build: { externalDependencies: ["kokoro-js", "@huggingface/transformers", "onnxruntime-node"] },
});
