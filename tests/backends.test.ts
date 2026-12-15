import { describe, expect, it, vi } from "vitest";
import { forward, parseBackends } from "../cloudflare/backends.js";

const env = { FLAMINGO_BACKENDS: "pc=https://pc.example.ts.net, space=https://user-flamingo.hf.space/", HF_TOKEN: "hf_test" };
const ask = (init: RequestInit & { cookie?: string } = {}) =>
  new Request("https://flamingo.pages.dev/eve/v1/flamingo/progress?x=1", {
    ...init,
    headers: { "x-flamingo-learner": "abcdefghijklmnop1234", ...(init.cookie ? { cookie: init.cookie } : {}) },
  });

describe("Cloudflare front door", () => {
  it("reads the servers in order", () => {
    expect(parseBackends(env.FLAMINGO_BACKENDS)).toEqual([
      { name: "pc", url: "https://pc.example.ts.net" },
      { name: "space", url: "https://user-flamingo.hf.space" },
    ]);
  });

  it("sends the request to the first server, with the learner's header", async () => {
    const fetcher = vi.fn(async () => new Response("ok"));
    const res = await forward(ask(), env, fetcher);
    expect(await res.text()).toBe("ok");
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://pc.example.ts.net/eve/v1/flamingo/progress?x=1");
    expect(new Headers(init.headers).get("x-flamingo-learner")).toBe("abcdefghijklmnop1234");
    expect(new Headers(init.headers).get("authorization")).toBeNull(); // the HF token only goes to the Space
    expect(res.headers.get("set-cookie")).toContain("flamingo-server=pc");
  });

  it("moves on when the PC is off, and the Space gets its token", async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.startsWith("https://pc.")) throw new TypeError("connection refused");
      return new Response("from space");
    });
    const res = await forward(ask({ method: "POST", body: JSON.stringify({ a: 1 }) }), env, fetcher as unknown as typeof fetch);
    expect(await res.text()).toBe("from space");
    const [, init] = fetcher.mock.calls[1] as unknown as [string, RequestInit];
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer hf_test");
    expect(new TextDecoder().decode(init.body as ArrayBuffer)).toBe('{"a":1}'); // the same body, sent again
    expect(res.headers.get("set-cookie")).toContain("flamingo-server=space");
  });

  it("keeps a learner on the server their conversation lives on", async () => {
    const fetcher = vi.fn(async () => new Response("ok"));
    const res = await forward(ask({ cookie: "flamingo-server=space" }), env, fetcher);
    expect((fetcher.mock.calls[0] as unknown as [string])[0]).toContain("hf.space");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("skips a sleeping server (503) and says so when none answers", async () => {
    const fetcher = vi.fn(async (url: string) => (url.startsWith("https://pc.") ? new Response("asleep", { status: 503 }) : new Response("awake")));
    expect(await (await forward(ask(), env, fetcher as unknown as typeof fetch)).text()).toBe("awake");
    const down = vi.fn(async () => {
      throw new TypeError("down");
    });
    const res = await forward(ask(), env, down);
    expect(res.status).toBe(503);
  });
});
