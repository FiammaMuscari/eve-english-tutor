import { MockLanguageModelV4 } from "ai/test";
import { generateText, streamText } from "ai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { flamingoModel, forgetBusy, freeFirst, markBusy, provider, quickCall, withFallbacks } from "../agent/lib/model";

const KEYS = ["FLAMINGO_MODEL_PROVIDER", "GOOGLE_GENERATIVE_AI_API_KEY", "VERCEL", "AI_GATEWAY_API_KEY", "VERCEL_OIDC_TOKEN", "GATEWAY_FALLBACK_MODELS"];
afterEach(() => {
  for (const k of KEYS) vi.unstubAllEnvs();
  forgetBusy();
});
const env = (vars: Record<string, string>) => {
  for (const k of KEYS) vi.stubEnv(k, "");
  for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v);
};

describe("which brain Flamingo uses", () => {
  it.each([
    [{}, "ollama"],
    [{ GOOGLE_GENERATIVE_AI_API_KEY: "k" }, "gemini"],
    [{ VERCEL: "1" }, "gateway"],
    [{ VERCEL_OIDC_TOKEN: "t" }, "gateway"],
    [{ AI_GATEWAY_API_KEY: "k" }, "gateway"],
    [{ VERCEL: "1", GOOGLE_GENERATIVE_AI_API_KEY: "k" }, "gemini"],
    [{ FLAMINGO_MODEL_PROVIDER: "ollama", GOOGLE_GENERATIVE_AI_API_KEY: "k" }, "ollama"],
    [{ FLAMINGO_MODEL_PROVIDER: " Gateway " }, "gateway"],
    [{ FLAMINGO_MODEL_PROVIDER: "nonsense", GOOGLE_GENERATIVE_AI_API_KEY: "k" }, "gemini"],
  ] as [Record<string, string>, string][])("%j → %s", (vars, expected) => {
    env(vars);
    expect(provider()).toBe(expected);
  });

  it("gateway: a model id string with fallbacks", () => {
    env({ FLAMINGO_MODEL_PROVIDER: "gateway" });
    const m = flamingoModel() as { model: unknown; modelOptions?: { providerOptions: { gateway: { models: string[] } } } };
    expect(typeof m.model).toBe("string");
    expect(m.modelOptions?.providerOptions.gateway.models.length).toBeGreaterThan(0);
    env({ FLAMINGO_MODEL_PROVIDER: "gateway", GATEWAY_FALLBACK_MODELS: "a/b, c/d ," });
    expect((flamingoModel() as typeof m).modelOptions?.providerOptions.gateway.models).toEqual(["a/b", "c/d"]);
  });

  it("gemini and ollama: model instances with a context window", () => {
    env({ FLAMINGO_MODEL_PROVIDER: "gemini", GOOGLE_GENERATIVE_AI_API_KEY: "k" });
    expect(flamingoModel().modelContextWindowTokens).toBe(1_000_000);
    env({ FLAMINGO_MODEL_PROVIDER: "ollama" });
    expect(flamingoModel().modelContextWindowTokens).toBe(16_384);
  });
});

describe("quickCall: guard rails for side calls", () => {
  it("caps output and sets a timeout", () => {
    env({ FLAMINGO_MODEL_PROVIDER: "gemini" });
    const q = quickCall(120, 1000);
    expect(q.maxOutputTokens).toBe(120);
    expect(q.abortSignal).toBeInstanceOf(AbortSignal);
    expect("frequencyPenalty" in q).toBe(false);
  });
  it("adds the anti-loop penalty only for Ollama", () => {
    env({ FLAMINGO_MODEL_PROVIDER: "ollama" });
    expect(quickCall(10)).toMatchObject({ frequencyPenalty: 0.3 });
  });
  it("aborts with the caller's signal too", () => {
    const ctrl = new AbortController();
    const q = quickCall(10, 60_000, ctrl.signal);
    ctrl.abort();
    expect(q.abortSignal.aborted).toBe(true);
  });
});

describe("withFallbacks: busy free-tier models hand over to the next", () => {
  const ok = (id: string, text: string) =>
    new MockLanguageModelV4({
      modelId: id,
      doGenerate: async () => ({
        content: [{ type: "text", text }],
        finishReason: { unified: "stop", raw: "stop" },
        usage: { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } },
        warnings: [],
      }),
    });
  const failing = (id: string, statusCode: number) =>
    new MockLanguageModelV4({
      modelId: id,
      doGenerate: async () => {
        throw Object.assign(new Error(`${id} says ${statusCode}`), { statusCode });
      },
    });

  it.each([429, 503, 500, 404])("moves on after a %i", async (status) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { text } = await generateText({ model: withFallbacks([failing("a", status), ok("b", "from b")]), prompt: "hi", maxRetries: 0 });
    expect(text).toBe("from b");
    expect(warn).toHaveBeenCalledOnce();
  });

  it("tries every model in order", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { text } = await generateText({ model: withFallbacks([failing("a", 429), failing("b", 503), ok("c", "from c")]), prompt: "hi", maxRetries: 0 });
    expect(text).toBe("from c");
  });

  it("doesn't hide real request errors (400, 401)", async () => {
    const second = ok("b", "never");
    const model = withFallbacks([failing("a", 400), second]);
    await expect(generateText({ model, prompt: "hi", maxRetries: 0 })).rejects.toThrow("a says 400");
    expect(second.doGenerateCalls).toHaveLength(0);
  });

  it("fails with the last error when every model is busy", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(generateText({ model: withFallbacks([failing("a", 429), failing("b", 429)]), prompt: "hi", maxRetries: 0 })).rejects.toThrow("b says 429");
  });

  it("tries a model that was just busy last, for a minute", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const a = failing("a", 503);
    const b = ok("b", "from b");
    await generateText({ model: withFallbacks([a, b]), prompt: "hi", maxRetries: 0 });
    await generateText({ model: withFallbacks([a, b]), prompt: "hi", maxRetries: 0 });
    expect(a.doGenerateCalls).toHaveLength(1);
    expect(b.doGenerateCalls).toHaveLength(2);

    const ids = (list: { modelId: string }[]) => list.map((m) => m.modelId);
    const now = Date.now();
    markBusy("x", now);
    expect(ids(freeFirst([{ modelId: "x" }, { modelId: "y" }], now + 1000))).toEqual(["y", "x"]);
    expect(ids(freeFirst([{ modelId: "x" }, { modelId: "y" }], now + 61_000))).toEqual(["x", "y"]);
  });

  it("returns a single model unchanged", () => {
    const only = ok("solo", "x");
    expect(withFallbacks([only])).toBe(only);
  });
});

describe("withFallbacks: a model that stalls hands the turn over", () => {
  const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } };
  /** A streaming model that waits `delay` ms before its first word (after the usual preamble). */
  const streaming = (id: string, text: string, delay: number) =>
    new MockLanguageModelV4({
      modelId: id,
      doStream: async ({ abortSignal }) => ({
        stream: new ReadableStream({
          async start(c) {
            c.enqueue({ type: "stream-start", warnings: [] });
            await new Promise<void>((resolve, reject) => {
              const t = setTimeout(resolve, delay);
              abortSignal?.addEventListener("abort", () => (clearTimeout(t), reject(new Error("aborted"))));
            }).catch((e) => c.error(e));
            if (abortSignal?.aborted) return;
            c.enqueue({ type: "text-start", id: "1" });
            for (const word of text.split(" ")) c.enqueue({ type: "text-delta", id: "1", delta: word + " " });
            c.enqueue({ type: "text-end", id: "1" });
            c.enqueue({ type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage });
            c.close();
          },
        }),
      }),
    });

  it("moves on when the first word doesn't come in time", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = streamText({ model: withFallbacks([streaming("slow", "late", 5_000), streaming("fast", "right away", 10)], 200), prompt: "hi", maxRetries: 0 });
    expect((await result.text).trim()).toBe("right away");
  });

  it("keeps every word of a model that starts in time", async () => {
    const result = streamText({ model: withFallbacks([streaming("a", "one two three", 50), streaming("b", "never", 10)], 500), prompt: "hi", maxRetries: 0 });
    expect((await result.text).trim()).toBe("one two three");
  });

  it("gives the last model all the time it needs", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = streamText({ model: withFallbacks([streaming("a", "x", 5_000), streaming("b", "slow but there", 400)], 100), prompt: "hi", maxRetries: 0 });
    expect((await result.text).trim()).toBe("slow but there");
  });
});

describe("withFallbacks: a side call that hangs hands over too", () => {
  const hanging = (id: string) =>
    new MockLanguageModelV4({
      modelId: id,
      doGenerate: ({ abortSignal }) =>
        new Promise((_, reject) => abortSignal?.addEventListener("abort", () => reject(new Error("aborted")))),
    });
  const answering = (id: string, text: string) =>
    new MockLanguageModelV4({
      modelId: id,
      doGenerate: async () => ({
        content: [{ type: "text", text }],
        finishReason: { unified: "stop", raw: "stop" },
        usage: { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } },
        warnings: [],
      }),
    });

  it("moves on when a model never answers", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { text } = await generateText({ model: withFallbacks([hanging("stuck"), answering("ok", "done")], 1000, 150), prompt: "hi", maxRetries: 0 });
    expect(text).toBe("done");
  });
});

describe("backup models after Gemini", () => {
  it("adds Groq and the PC's Ollama only when they are set up", async () => {
    const { backupModels } = await import("../agent/lib/model");
    vi.stubEnv("GROQ_API_KEY", "");
    vi.stubEnv("OLLAMA_BASE_URL", "");
    expect(backupModels()).toEqual([]);
    vi.stubEnv("GROQ_API_KEY", "gsk_test");
    vi.stubEnv("OLLAMA_BASE_URL", "http://localhost:11434/v1");
    expect(backupModels().map((m) => m.modelId)).toEqual(["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "qwen3:8b"]);
    vi.unstubAllEnvs();
  });
});
