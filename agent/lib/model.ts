import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { wrapLanguageModel } from "ai";

/** The provider-level model type (taken from the AI SDK so we need no extra dependency). */
type LanguageModelV4 = Extract<
  Parameters<typeof wrapLanguageModel>[0]["model"],
  { specificationVersion: "v4" }
>;

/**
 * Flamingo's brain. Three options, all free to run:
 *
 * - "gateway": eve's native path, the Vercel AI Gateway. Deployed on Vercel it signs in with the
 *   project's OIDC token (no API key), and the gateway's monthly free credit covers a small, cheap
 *   model for a long time. Vercel only unlocks that credit (even for $0 models) once the account
 *   has a credit card on file. Locally, `eve link` pulls a VERCEL_OIDC_TOKEN (valid 12 h; run
 *   `eve link` again to refresh), or set AI_GATEWAY_API_KEY.
 * - "gemini": Google AI Studio's free tier, with your own GOOGLE_GENERATIVE_AI_API_KEY. No card.
 * - "ollama": a model on your own PC. Free and unlimited, but a deployment can't reach it.
 *
 * FLAMINGO_MODEL_PROVIDER picks one. Unset: Gemini if its key is set, the gateway on Vercel or
 * when gateway credentials exist, otherwise Ollama.
 */
export type Provider = "gateway" | "gemini" | "ollama";

// Cheap, fast, good at following a long tutoring prompt in English and Spanish.
const GATEWAY_MODEL = "anthropic/claude-haiku-5.5";
// Tried in order when the main model fails or is unavailable. The last one costs nothing.
const GATEWAY_FALLBACKS = ["google/gemini-2.5-flash-lite", "nvidia/nemotron-3.5-lightning-free"];

// Gemini free tier: the lite model answers in under a second and has the most generous limits.
// Free-tier models get busy ("high demand", 503) or rate-limited (429); then the next one answers.
const GEMINI_MODEL = "gemini-3.5-flash-lite";
// Several families, since busy spells hit one family at a time (lite models first: fastest).
const GEMINI_FALLBACKS = [
  "gemini-flash-lite-latest",
  "gemini-3.1-flash-lite",
  "gemini-3.6-flash",
  "gemini-3-flash-preview",
  "gemini-3.5-flash",
  "gemini-flash-latest",
];

// Groq's free tier: its own daily quota, and very fast. Tried when every Gemini model is busy.
const GROQ_MODELS = ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"];

/**
 * Backups after Gemini, all free: Groq (GROQ_API_KEY; GROQ_MODELS overrides the list), then
 * Ollama on the PC when OLLAMA_BASE_URL is set (the PC's own server sets it; the Space can't
 * reach it). With many learners at once, Gemini's per-minute limit is what runs out first.
 */
export function backupModels(): LanguageModelV4[] {
  const out: LanguageModelV4[] = [];
  if (process.env.GROQ_API_KEY) {
    const groq = createOpenAICompatible({
      name: "groq",
      baseURL: "https://api.groq.com/openai/v1",
      apiKey: process.env.GROQ_API_KEY,
      includeUsage: true,
    });
    const list = (process.env.GROQ_MODELS ?? "").split(",").map((m) => m.trim()).filter(Boolean);
    // Groq's Llama models reject `reasoning_effort` (sent for reasoning: "none"): leave it out.
    const plain = (id: string) =>
      wrapLanguageModel({
        model: groq(id) as LanguageModelV4,
        middleware: { specificationVersion: "v4", transformParams: async ({ params }) => ({ ...params, reasoning: undefined }) },
      });
    for (const id of list.length ? list : GROQ_MODELS) out.push(plain(id));
  }
  if (process.env.OLLAMA_BASE_URL) {
    const ollama = createOpenAICompatible({ name: "ollama", baseURL: process.env.OLLAMA_BASE_URL, includeUsage: true });
    out.push(ollama(process.env.OLLAMA_MODEL ?? "qwen3:8b") as LanguageModelV4);
  }
  return out;
}

/** Models that just said "busy": skipped to the back of the line for a minute. */
const BUSY_MS = 60_000;
const busyUntil = new Map<string, number>();

/** The models in order, busy ones last (so a busy spell costs one failed call, not one per turn). */
export function freeFirst<T extends { modelId: string }>(models: T[], now = Date.now()): T[] {
  const busy = (m: T) => (busyUntil.get(m.modelId) ?? 0) > now;
  return [...models.filter((m) => !busy(m)), ...models.filter(busy)];
}

export function markBusy(modelId: string, now = Date.now()) {
  busyUntil.set(modelId, now + BUSY_MS);
}

/** For tests. */
export function forgetBusy() {
  busyUntil.clear();
}

/** True for errors another model may not have: overload, rate limit, outage, retired model. */
function worthAnotherModel(error: unknown) {
  if (error instanceof Error && error.name === "AbortError") return false;
  const status = (error as { statusCode?: number })?.statusCode;
  return status === undefined || status === 404 || status === 408 || status === 429 || status >= 500;
}

/**
 * How long a model may take to start answering before the next one gets the turn. Free models
 * sometimes stall without failing (a reply took 42 s once); a healthy one starts in 1-3 s.
 */
export const FIRST_WORD_MS = 7_000;

type StreamResult = Awaited<ReturnType<LanguageModelV4["doStream"]>>;
type StreamParams = Parameters<LanguageModelV4["doStream"]>[0];
type Part = StreamResult["stream"] extends ReadableStream<infer P> ? P : never;

/** Chunks that come before the model has really said anything. */
const PREAMBLE = new Set(["stream-start", "response-metadata", "raw"]);

/**
 * `model.doStream`, but it fails (408, so the next model is tried) when no real output arrives
 * within `ms`. The chunks read while waiting are replayed, so nothing is lost.
 */
export async function streamWithin(model: LanguageModelV4, params: StreamParams, ms: number): Promise<StreamResult> {
  const stall = new AbortController();
  const timer = setTimeout(() => stall.abort(), ms);
  const signal = params.abortSignal ? AbortSignal.any([params.abortSignal, stall.signal]) : stall.signal;
  const slow = () => Object.assign(new Error(`no answer within ${ms / 1000}s`), { name: "SlowModelError", statusCode: 408 });
  try {
    const result = await model.doStream({ ...params, abortSignal: signal });
    const reader = result.stream.getReader();
    const early: Part[] = [];
    let done = false;
    // Wait for the first real output, keeping the preamble chunks to replay them.
    const stalled = new Promise<never>((_, reject) => stall.signal.addEventListener("abort", () => reject(slow())));
    stalled.catch(() => {});
    while (true) {
      const next = await Promise.race([reader.read(), stalled]);
      if (next.done) {
        done = true;
        break;
      }
      early.push(next.value);
      if (!PREAMBLE.has((next.value as { type?: string }).type ?? "")) break;
    }
    clearTimeout(timer);
    const stream = new ReadableStream<Part>({
      start(controller) {
        for (const part of early) controller.enqueue(part);
        if (done) controller.close();
      },
      async pull(controller) {
        const next = await reader.read();
        if (next.done) controller.close();
        else controller.enqueue(next.value);
      },
      cancel: (reason) => reader.cancel(reason),
    });
    return { ...result, stream };
  } catch (error) {
    clearTimeout(timer);
    if (stall.signal.aborted && !params.abortSignal?.aborted) throw slow();
    throw error;
  }
}

/** Side calls (analysis, translation) wait for the whole answer, so they get a little longer. */
export const WHOLE_ANSWER_MS = 10_000;

type GenerateResult = Awaited<ReturnType<LanguageModelV4["doGenerate"]>>;

/** `model.doGenerate`, but it fails (408, so the next model is tried) after `ms`. */
export async function generateWithin(model: LanguageModelV4, params: StreamParams, ms: number): Promise<GenerateResult> {
  const stall = new AbortController();
  const timer = setTimeout(() => stall.abort(), ms);
  const signal = params.abortSignal ? AbortSignal.any([params.abortSignal, stall.signal]) : stall.signal;
  try {
    return await model.doGenerate({ ...params, abortSignal: signal });
  } catch (error) {
    if (stall.signal.aborted && !params.abortSignal?.aborted)
      throw Object.assign(new Error(`no answer within ${ms / 1000}s`), { name: "SlowModelError", statusCode: 408 });
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** One model that tries each of `models` in order, moving on when one is busy, unavailable or stalled. */
export function withFallbacks(
  models: LanguageModelV4[],
  firstWordMs = FIRST_WORD_MS,
  wholeAnswerMs = WHOLE_ANSWER_MS,
  /** Slow answers don't mark a model busy (audio calls are slower by nature: the chat must not suffer). */
  slowIsNormal = false,
): LanguageModelV4 {
  const [first, ...rest] = models;
  if (!first || rest.length === 0) return first!;
  async function attempt<T>(call: (model: LanguageModelV4, last: boolean) => PromiseLike<T>) {
    let lastError: unknown;
    const order = freeFirst(models);
    for (const [i, model] of order.entries()) {
      try {
        return await call(model, i === order.length - 1);
      } catch (error) {
        lastError = error;
        if (!worthAnotherModel(error)) throw error;
        if (!(slowIsNormal && (error as { name?: string }).name === "SlowModelError")) markBusy(model.modelId);
        const e = error as { statusCode?: number; message?: string };
        console.warn(`[flamingo] ${model.modelId} failed (${e.statusCode ?? "no status"}: ${String(e.message).slice(0, 160)}); trying the next model`);
      }
    }
    throw lastError;
  }
  return wrapLanguageModel({
    model: first,
    middleware: {
      specificationVersion: "v4",
      wrapGenerate: ({ params }) =>
        attempt((model, last) => (last ? model.doGenerate(params) : generateWithin(model, params, wholeAnswerMs))),
      // The last model in line gets all the time it needs: better slow than no answer.
      wrapStream: ({ params }) =>
        attempt((model, last) => (last ? model.doStream(params) : streamWithin(model, params, firstWordMs))),
    },
  });
}

export function provider(): Provider {
  const chosen = process.env.FLAMINGO_MODEL_PROVIDER?.trim().toLowerCase();
  if (chosen === "gateway" || chosen === "gemini" || chosen === "ollama") return chosen;
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) return "gemini";
  if (process.env.VERCEL || process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN) {
    return "gateway";
  }
  return "ollama";
}

/** GATEWAY_FALLBACK_MODELS (comma-separated) overrides the list; unset or blank keeps the default. */
function gatewayFallbacks() {
  const list = (process.env.GATEWAY_FALLBACK_MODELS ?? "").split(",").map((m) => m.trim()).filter(Boolean);
  return list.length ? list : GATEWAY_FALLBACKS;
}

/** Provider options that apply to every call: no thinking on Ollama, fallbacks on the gateway. */
function providerOptions() {
  return {
    ollama: { reasoningEffort: "none" },
    gateway: { models: gatewayFallbacks() },
  };
}

/**
 * Settings for the small side calls (translation, tips, analysis): a hard cap on output and a
 * time limit, so one runaway generation can't freeze the app. qwen3 on Ollama can fall into a
 * repetition loop on greedy decoding, and Ollama serves one request at a time; the frequency
 * penalty only goes to Ollama, since hosted models don't need it (and some reject it).
 */
export function quickCall(maxOutputTokens: number, timeoutMs = 25_000, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(timeoutMs);
  return {
    maxOutputTokens,
    temperature: 0.2,
    // Gemini 3's thinking counts against maxOutputTokens: with it on, translations and the
    // progress analysis came back cut off ("could not parse"). Side calls never need it.
    reasoning: "none" as const,
    ...(provider() === "ollama" ? { frequencyPenalty: 0.3 } : {}),
    abortSignal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    providerOptions: providerOptions(),
  };
}

/**
 * The model that listens to recordings (pronunciation practice). Audio takes longer than text, so
 * each model gets more time, fewer of them are tried, and a slow one isn't marked busy for the chat.
 */
export function listeningModel() {
  if (provider() !== "gemini") return flamingoModel().model;
  const google = createGoogleGenerativeAI({ apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY });
  const ids = [process.env.GEMINI_MODEL ?? GEMINI_MODEL, ...GEMINI_FALLBACKS];
  const unique = ids.filter((id, i) => ids.indexOf(id) === i).slice(0, 3);
  return withFallbacks(unique.map((id) => google(id)), FIRST_WORD_MS, 4_500, true);
}

export function flamingoModel() {
  const which = provider();

  if (which === "gateway") {
    return {
      // A gateway model ID string: eve and the AI SDK route it through the AI Gateway.
      model: process.env.GATEWAY_MODEL ?? GATEWAY_MODEL,
      // A spoken chat wants quick answers more than long thinking.
      reasoning: "none" as const,
      modelOptions: { providerOptions: providerOptions() },
    };
  }

  if (which === "gemini") {
    const google = createGoogleGenerativeAI({
      apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
    });
    const ids = [process.env.GEMINI_MODEL ?? GEMINI_MODEL, ...GEMINI_FALLBACKS];
    const unique = ids.filter((id, i) => ids.indexOf(id) === i);
    return {
      model: withFallbacks([...unique.map((id) => google(id)), ...backupModels()]),
      modelContextWindowTokens: 1_000_000,
      // Gemini 3 models "think" before answering unless told not to: seconds of silence in a
      // spoken chat. The SDK maps this to each model's lowest setting (budget 0 or "minimal").
      reasoning: "none" as const,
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
