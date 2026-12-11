import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { accountPath, learnerOfAccount, rememberName, verifyGoogle } from "../agent/lib/account";
import { GUEST, readData, updateData } from "../agent/lib/store";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "flamingo-account-"));
  process.env.FLAMINGO_DATA_DIR = dir;
});
afterAll(() => rm(dir, { recursive: true, force: true }));

const CLIENT = "123-abc.apps.googleusercontent.com";
const TOKEN = "x".repeat(60);
const google = (claims: Record<string, unknown>, ok = true) =>
  (async () => new Response(JSON.stringify(claims), { status: ok ? 200 : 400 })) as unknown as typeof fetch;
const good = { aud: CLIENT, iss: "https://accounts.google.com", exp: String(Math.floor(Date.now() / 1000) + 600), sub: "1122334455", given_name: "Ana" };

describe("sign-in with Google", () => {
  it("accepts a token Google confirms for this app", async () => {
    expect(await verifyGoogle(TOKEN, CLIENT, google(good))).toEqual({ sub: "1122334455", name: "Ana" });
  });

  it("rejects a token for another app, an expired one, a wrong issuer, or one Google doesn't know", async () => {
    expect(await verifyGoogle(TOKEN, CLIENT, google({ ...good, aud: "someone-else.apps.googleusercontent.com" }))).toBeNull();
    expect(await verifyGoogle(TOKEN, CLIENT, google({ ...good, exp: "1000" }))).toBeNull();
    expect(await verifyGoogle(TOKEN, CLIENT, google({ ...good, iss: "https://evil.example" }))).toBeNull();
    expect(await verifyGoogle(TOKEN, CLIENT, google({ error: "invalid_token" }, false))).toBeNull();
    expect(await verifyGoogle("", CLIENT, google(good))).toBeNull();
    expect(await verifyGoogle(TOKEN, "", google(good))).toBeNull(); // sign-in not set up
  });

  it("never sends the token in the address", async () => {
    let seen = "";
    const spy = (async (url: string, init: RequestInit) => {
      seen = `${url} ${String(init.body)}`;
      return new Response(JSON.stringify(good));
    }) as unknown as typeof fetch;
    await verifyGoogle(TOKEN, CLIENT, spy);
    expect(seen.split(" ")[0]).toBe("https://oauth2.googleapis.com/tokeninfo");
    expect(seen.split(" ")[1]).toContain(TOKEN);
  });

  it("the first sign-in keeps what the device already had; later ones get the same progress back", async () => {
    const phone = "aaaaaaaa-1111-4222-8333-444444444444";
    const laptop = "bbbbbbbb-1111-4222-8333-555555555555";
    await updateData((d) => void (d.turns = 12), phone); // practiced before signing in
    const user = { sub: "1122334455", name: "Ana" };
    expect(await learnerOfAccount(user, phone)).toBe(phone);
    expect(await learnerOfAccount(user, laptop)).toBe(phone); // another device, same account
    expect((await readData(phone)).turns).toBe(12);
    expect(await learnerOfAccount({ sub: "999", name: "" }, laptop)).toBe(laptop); // another person
    expect(await learnerOfAccount({ sub: "777", name: "" }, GUEST)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("stores a hash of the account, never Google's id", () => {
    expect(accountPath("1122334455")).toMatch(/^accounts\/[0-9a-f]{40}\.json$/);
    expect(accountPath("1122334455")).not.toContain("1122334455");
  });

  it("tells Flamingo their name once", async () => {
    const id = "cccccccc-1111-4222-8333-666666666666";
    await rememberName(id, "Ana");
    await rememberName(id, "Ana María");
    expect((await readData(id)).profile).toEqual(["Their name is Ana."]);
  });
});
