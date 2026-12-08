import { defineEvalConfig } from "eve/evals";

// Flamingo runs on a local Ollama model that serves one request at a time: run evals one by one,
// with room for a cold model load on the first turn.
export default defineEvalConfig({
  maxConcurrency: 1,
  timeoutMs: 180_000,
});
