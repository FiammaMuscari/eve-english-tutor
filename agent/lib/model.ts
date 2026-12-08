import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

/**
 * Picks the brain from FLAMINGO_MODEL_PROVIDER:
 * - "ollama" (default): local, free and unlimited. Vercel can't reach your PC, so not for deploy.
 * - "gemini": Google's free tier. Used for the deployed version.
 */
/**
 * Settings for the small side calls (translation, tips, analysis). qwen3 on greedy decoding can
 * fall into a repetition loop and generate for minutes; since Ollama serves one request at a time,
 * that would freeze the whole app. So: no thinking, a hard cap on output, and a time limit.
 */
export function quickCall(maxOutputTokens: number, timeoutMs = 25_000, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(timeoutMs);
  return {
    maxOutputTokens,
    temperature: 0.2,
    frequencyPenalty: 0.3,
    abortSignal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    providerOptions: { ollama: { reasoningEffort: "none" } },
  };
}

export function flamingoModel() {
  const provider = process.env.FLAMINGO_MODEL_PROVIDER ?? (process.env.VERCEL ? "gemini" : "ollama");

  if (provider === "gemini") {
    const google = createGoogleGenerativeAI({
      apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
    });
    return {
      model: google(process.env.GEMINI_MODEL ?? "gemini-flash-latest"),
      modelContextWindowTokens: 1_000_000,
    };
  }

  const ollama = createOpenAICompatible({
    name: "ollama",
    baseURL: process.env.OLLAMA_BASE_URL ?? "http://localhost:11434/v1",
    includeUsage: true,
    // Ollama enforces JSON schemas natively (used by the progress analysis hook).
    supportsStructuredOutputs: true,
  });
  return {
    model: ollama(process.env.OLLAMA_MODEL ?? "qwen3:8b"),
    // qwen3 "thinks" before answering by default; for a spoken chat, speed matters more.
    reasoning: "none" as const,
    // Must match OLLAMA_CONTEXT_LENGTH, which scripts/start-ollama.ps1 sets.
    // 16K fits next to qwen3:8b in an 8 GB GPU (with q8_0 KV cache); eve compacts beyond it.
    modelContextWindowTokens: 16_384,
  };
}
