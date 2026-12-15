import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// An in-memory Supabase table behind its REST API (the subset store.ts uses), so the shared
// store can be tested without a network.
type Row = { path: string; body: unknown; version: number };
const table = new Map<string, Row>();
let beforeWrite: (() => void) | null = null;

function fakeSupabase(input: RequestInfo | URL, init: RequestInit = {}) {
  const url = new URL(String(input));
  const q = (k: string) => url.searchParams.get(k)?.replace(/^eq\./, "");
  const method = init.method ?? "GET";
  const body = init.body ? JSON.parse(String(init.body)) : undefined;
  const prefer = new Headers(init.headers).get("prefer") ?? "";
  if (method !== "GET") {
    const hook = beforeWrite;
    beforeWrite = null;
    hook?.(); // another server saves right now
  }
  if (method === "GET") {
    const row = table.get(q("path")!);
    return Response.json(row ? [{ body: row.body, version: row.version }] : []);
  }
  if (method === "POST") {
    const current = table.get(body.path);
    if (current && !prefer.includes("merge-duplicates")) return new Response("duplicate key", { status: 409 });
    table.set(body.path, { path: body.path, body: body.body, version: current ? current.version + 1 : (body.version ?? 1) });
    return new Response(null, { status: 201 });
  }
  if (method === "PATCH") {
    const row = table.get(q("path")!);
    if (!row || row.version !== Number(q("version"))) return Response.json([]);
    table.set(row.path, { ...row, body: body.body, version: body.version });
    return Response.json([{ version: body.version }]);
  }
  return new Response("unexpected", { status: 500 });
}

const { readData, updateData, readDoc, writeDoc, usesBlob } = await import("../agent/lib/store");
const { usesSupabase } = await import("../agent/lib/supabase");

const LEARNER = "abcdefghijklmnop1234";

beforeEach(() => {
  table.clear();
  vi.stubEnv("FLAMINGO_STORAGE", "supabase");
  vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_test");
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => fakeSupabase(input, init)));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("shared progress (Supabase)", () => {
  it("is used only when asked for, with its keys", () => {
    expect(usesSupabase()).toBe(true);
    expect(usesBlob()).toBe(false);
    vi.stubEnv("FLAMINGO_STORAGE", "");
    expect(usesSupabase()).toBe(false);
    vi.stubEnv("FLAMINGO_STORAGE", "supabase");
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    expect(usesSupabase()).toBe(false);
  });

  it("saves and reads back a learner's progress, under the same path as on disk", async () => {
    await updateData((d) => {
      d.turns = 3;
    }, LEARNER);
    expect(table.has(`learners/${LEARNER}.json`)).toBe(true);
    expect((await readData(LEARNER)).turns).toBe(3);
  });

  it("never loses a turn saved by the other server at the same moment", async () => {
    await updateData((d) => {
      d.turns = 1;
    }, LEARNER);
    beforeWrite = () => {
      const row = table.get(`learners/${LEARNER}.json`)!;
      table.set(row.path, { ...row, body: { ...(row.body as object), profile: ["Lives in Rosario."] }, version: row.version + 1 });
    };
    await updateData((d) => {
      d.turns += 1;
    }, LEARNER);
    const data = await readData(LEARNER);
    expect(data.turns).toBe(2);
    expect(data.profile).toEqual(["Lives in Rosario."]);
  });

  it("two first saves of a new learner both land", async () => {
    beforeWrite = () => table.set(`learners/${LEARNER}.json`, { path: `learners/${LEARNER}.json`, body: { profile: ["Likes cats."] }, version: 1 });
    await updateData((d) => {
      d.turns += 1;
    }, LEARNER);
    const data = await readData(LEARNER);
    expect(data.turns).toBe(1);
    expect(data.profile).toEqual(["Likes cats."]);
  });

  it("keeps an account's pointer", async () => {
    await writeDoc("accounts/x.json", { learner: LEARNER });
    expect(await readDoc<{ learner: string }>("accounts/x.json")).toEqual({ learner: LEARNER });
    expect(await readDoc("accounts/missing.json")).toBeNull();
  });

  it("sends the new secret key only as apikey", async () => {
    await readData(LEARNER);
    const init = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0]![1] as RequestInit;
    const h = new Headers(init.headers);
    expect(h.get("apikey")).toBe("sb_secret_test");
    expect(h.get("authorization")).toBeNull();
  });
});
