import { defineAgent } from "eve";
import { flamingoModel } from "./lib/model";

export default defineAgent({
  description: "Flamingo: a warm, voice-first English conversation tutor for Spanish speakers.",
  ...flamingoModel(),
  // Kokoro's speech engine (lib/tts.ts) loads a native ONNX Runtime binary by a relative path,
  // which breaks when bundled: keep these packages as they are in the deployed function.
  build: { externalDependencies: ["kokoro-js", "@huggingface/transformers", "onnxruntime-node"] },
});
