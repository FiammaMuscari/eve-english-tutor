import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deviceAuth, GUEST, LEARNER_HEADER, learnerKey, learnerOf, readData, updateData } from "../agent/lib/store";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "flamingo-learners-"));
  process.env.FLAMINGO_DATA_DIR = dir;
});
afterAll(() => rm(dir, { recursive: true, force: true }));

const ANA = "3f2c1a9e-7b64-4d0e-9a11-5c8e2f6b7d10";
const LEO = "b81d4e2a-0c3f-4f7a-8e55-1a2b3c4d5e6f";

describe("every visitor has their own progress", () => {
  it("what one learner does never shows up in another's progress", async () => {
    await updateData((d) => void d.profile.push("She is a line cook."), ANA);
    await updateData((d) => void (d.turns += 3), LEO);
    expect((await readData(ANA)).profile).toEqual(["She is a line cook."]);
    expect((await readData(ANA)).turns).toBe(0);
    expect((await readData(LEO)).profile).toEqual([]);
    expect((await readData(LEO)).turns).toBe(3);
    expect((await readData(GUEST)).profile).toEqual([]);
    expect((await readdir(path.join(dir, "learners"))).sort()).toEqual([`${ANA}.json`, `${LEO}.json`].sort());
  });

  it("the single file from before is never what a visitor gets", async () => {
    await updateData((d) => void d.profile.push("An old fact."));
    expect((await readData()).profile).toEqual(["An old fact."]);
    expect((await readData(GUEST)).profile).toEqual([]);
    expect((await readData(ANA)).profile).not.toContain("An old fact.");
  });

  it("an id that isn't a plain key is the guest: it can't point at another file", () => {
    for (const bad of ["", "short", "../../etc/passwd", "a/b/c/d/e/f/g/h/i/j/k", "x".repeat(200), "ñandú-ñandú-ñandú-ñ", null, undefined])
      expect(learnerKey(bad), String(bad)).toBe(GUEST);
    expect(learnerKey(ANA)).toBe(ANA);
  });

  it("knows the learner from the app's request and from an eve session's caller", () => {
    expect(learnerOf(new Request("http://x/", { headers: { [LEARNER_HEADER]: ANA } }))).toBe(ANA);
    expect(learnerOf(new Request("http://x/"))).toBe(GUEST);
    expect(learnerOf({ session: { auth: { initiator: deviceAuth(ANA), current: null } } })).toBe(ANA);
    expect(learnerOf({ session: { auth: { initiator: null, current: deviceAuth(LEO) } } })).toBe(LEO);
    // A schedule (eve's own identity), the TUI or no auth at all: the guest.
    expect(learnerOf({ session: { auth: { initiator: { principalId: "eve:app" }, current: null } } })).toBe(GUEST);
    expect(learnerOf({ session: { auth: null } })).toBe(GUEST);
    expect(learnerOf(null)).toBe(GUEST);
  });
});

describe("learning Spanish is a learner of its own", () => {
  it("the Spanish side of a device has separate progress, and the server knows which side it is", async () => {
    const { learningOf } = await import("../agent/lib/store");
    await updateData((d) => void (d.turns = 7), ANA);
    await updateData((d) => void (d.turns = 2), `${ANA}_es`);
    expect((await readData(ANA)).turns).toBe(7);
    expect((await readData(`${ANA}_es`)).turns).toBe(2);
    expect(learningOf(new Request("http://x/", { headers: { [LEARNER_HEADER]: `${ANA}_es` } }))).toBe("es");
    expect(learningOf(new Request("http://x/", { headers: { [LEARNER_HEADER]: ANA } }))).toBe("en");
    expect(learningOf({ session: { auth: { initiator: deviceAuth(`${ANA}_es`), current: null } } })).toBe("es");
    expect(learningOf(null)).toBe("en");
  });
});
