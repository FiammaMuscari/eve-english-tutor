import { afterEach, describe, expect, it, vi } from "vitest";

// On Vercel, Kokoro must never run: the voice comes from the PC, or the device speaks.
const { loadKokoro, synthesizeWav } = await import("../agent/lib/tts");
const { default: channel } = await import("../agent/channels/flamingo");

type Route = { method: string; path: string; handler: (req: Request, ctx: unknown) => Promise<Response> };
const routes = (channel as unknown as { routes: Route[] }).routes;
const route = (method: string, path: string) => routes.find((r) => r.method === method && r.path === path)!;
const post = (path: string, body: unknown) =>
  route("POST", path).handler(
    new Request(`https://x${path}`, { method: "POST", headers: { "content-type": "application/json", "x-flamingo-learner": "abcdefghijklmnop1234" }, body: JSON.stringify(body) }),
    {},
  );

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the Vercel lock", () => {
  it("never loads or runs Kokoro on Vercel", async () => {
    vi.stubEnv("VERCEL", "1");
    await expect(loadKokoro()).rejects.toThrow(/never runs on Vercel/);
    await expect(synthesizeWav("hi")).rejects.toThrow(/never runs on Vercel/);
  });

  it("asks the PC for the voice and streams its answer", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("FLAMINGO_VOICE_FROM", "https://pc.example.ts.net/");
    const fetcher = vi.fn(async () => new Response(new Uint8Array([0, 0, 0, 1, 9]), { headers: { "content-type": "application/octet-stream" } }));
    vi.stubGlobal("fetch", fetcher);
    const res = await post("/eve/v1/flamingo/tts-stream", { parts: ["Hello there."], format: "mp3" });
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([0, 0, 0, 1, 9]));
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://pc.example.ts.net/eve/v1/flamingo/tts-stream");
    expect(new Headers(init.headers).get("x-flamingo-learner")).toBe("abcdefghijklmnop1234");
    expect(JSON.parse(String(init.body))).toMatchObject({ parts: ["Hello there."], format: "mp3" });
  });

  it("answers 503 when the PC is off, so the device's voice speaks", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("FLAMINGO_VOICE_FROM", "https://pc.example.ts.net");
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("offline");
    }));
    expect((await post("/eve/v1/flamingo/tts-stream", { parts: ["Hi."] })).status).toBe(503);
    expect((await post("/eve/v1/flamingo/tts", { text: "Hi." })).status).toBe(503);
  });
});
