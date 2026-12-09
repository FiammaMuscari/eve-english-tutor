import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  levelOf,
  localDate,
  markPracticed,
  progressSummary,
  readData,
  recordSessionEnd,
  recordSpeech,
  streak,
  today,
  updateData,
  type FlamingoData,
} from "../agent/lib/store";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "flamingo-test-"));
  process.env.FLAMINGO_DATA_DIR = dir;
  process.env.FLAMINGO_TIMEZONE = "America/Argentina/Buenos_Aires";
});
afterAll(() => rm(dir, { recursive: true, force: true }));
afterEach(() => vi.useRealTimers());

const fresh = async (): Promise<FlamingoData> => structuredClone(await readData());

describe("storage", () => {
  it("starts empty when there is no data file", async () => {
    const d = await fresh();
    expect(d.turns).toBe(0);
    expect(d.mistakes).toEqual([]);
    expect(d.practiceDays).toEqual([]);
  });

  it("writes and reads back, serializing concurrent updates", async () => {
    await Promise.all(Array.from({ length: 10 }, () => updateData((d) => void (d.turns += 1))));
    expect((await readData()).turns).toBe(10);
    const raw = JSON.parse(await readFile(path.join(dir, "flamingo.json"), "utf8"));
    expect(raw.turns).toBe(10);
  });

  it("a failing update doesn't block the next ones", async () => {
    await expect(updateData(() => { throw new Error("boom"); })).rejects.toThrow("boom");
    await updateData((d) => void (d.turns += 1));
    expect((await readData()).turns).toBe(11);
  });
});

describe("dates and streaks", () => {
  it("uses the learner's time zone for 'today'", () => {
    // 02:00 UTC is still the previous day in Buenos Aires (UTC-3).
    expect(localDate(new Date("2026-12-07T02:00:00Z"))).toBe("2026-12-06");
    expect(localDate(new Date("2026-12-07T15:00:00Z"))).toBe("2026-12-07");
  });

  it("counts consecutive days ending today, or yesterday when today isn't done yet", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T15:00:00Z"));
    expect(streak([])).toBe(0);
    expect(streak(["2026-12-07"])).toBe(1);
    expect(streak(["2026-12-05", "2026-12-06", "2026-12-07"])).toBe(3);
    expect(streak(["2026-12-05", "2026-12-06"])).toBe(2); // today not practiced yet
    expect(streak(["2026-12-04", "2026-12-07"])).toBe(1); // gap breaks it
    expect(streak(["2026-12-01", "2026-12-02"])).toBe(0);
  });

  it("marks today as practiced once", async () => {
    const d = await fresh();
    markPracticed(d);
    markPracticed(d);
    expect(d.practiceDays).toEqual([today()]);
  });
});

describe("level and CEFR", () => {
  it("starts at level 1, English not measured yet", async () => {
    const d = await fresh();
    d.turns = 0;
    expect(levelOf(d)).toMatchObject({ level: 1, xp: 0, cefr: null });
  });

  it("rises with practice", async () => {
    const d = await fresh();
    d.turns = 40; // 200 XP
    const l = levelOf(d);
    expect(l.xp).toBe(200);
    expect(l.level).toBe(3);
    expect(l.cefr).toBeNull(); // practicing a lot never raises the English level by itself
    expect(l.levelProgress).toBeGreaterThanOrEqual(0);
    expect(l.levelProgress).toBeLessThan(1);
  });

  it("measures the English level from what they said", async () => {
    const d = await fresh();
    d.samples = [
      "Yesterday I went to the office early because I had a meeting with my new team.",
      "I think that remote work is great, although sometimes I feel a bit lonely at home.",
      "When I was a child, I used to play football with my cousins every weekend.",
      "I have been learning English for two years and I would like to travel to Canada.",
      "If I had more time, I would read more books, which is something I really enjoy.",
    ].map((text) => ({ at: "", text, mistakes: 0 }));
    const l = levelOf(d);
    expect(l.cefr).toMatch(/B1|B2|C1/);
    expect(l.english.confidence).toBe("baja");
  });
});

describe("pronunciation stats and summary", () => {
  it("counts unclear words and keeps the last 200 clarity scores", async () => {
    const d = await fresh();
    recordSpeech(d, 0.8, ["three", "think"]);
    recordSpeech(d, null, ["three"]);
    expect(d.clarity).toHaveLength(1);
    expect(d.pronunciation.find((p) => p.word === "three")?.count).toBe(2);
    for (let i = 0; i < 250; i++) recordSpeech(d, 0.5, []);
    expect(d.clarity).toHaveLength(200);
  });

  it("summarizes totals, top mistake categories and average clarity", async () => {
    const d = await fresh();
    const m = (category: FlamingoData["mistakes"][number]["category"]) => ({ id: "", at: "", original: "", correction: "", category, explanation: "" });
    d.mistakes = [m("grammar"), m("verb-tense"), m("verb-tense"), m("preposition")];
    d.clarity = [{ at: "", score: 0.9 }, { at: "", score: 0.7 }];
    const s = progressSummary(d);
    expect(s.totals.mistakes).toBe(4);
    expect(s.topCategories[0]).toEqual({ category: "verb-tense", count: 2 });
    expect(s.clarity).toBe(80);
    expect(progressSummary({ ...d, clarity: [] }).clarity).toBeNull();
  });
});

describe("sessions the app records when you leave", () => {
  const end = (over: object = {}) => ({ id: "s1", topic: "travel", turns: 3, startedAt: "2026-01-01T10:00:00.000Z", ...over });
  it("counts a session you spoke in, once", async () => {
    const d = await fresh();
    d.sessions = [];
    expect(recordSessionEnd(d, end())).toBe(true);
    expect(recordSessionEnd(d, end())).toBe(false); // the same one sent twice
    expect(d.sessions).toHaveLength(1);
    expect(d.sessions[0]).toMatchObject({ topic: "travel", auto: true, turns: 3 });
    expect(levelOf(d).xp).toBeGreaterThanOrEqual(20);
  });
  it("skips sessions with nothing said", async () => {
    const d = await fresh();
    d.sessions = [];
    expect(recordSessionEnd(d, end({ turns: 0 }))).toBe(false);
    expect(d.sessions).toHaveLength(0);
  });
  it("doesn't add one on top of Flamingo's goodbye recap", async () => {
    const d = await fresh();
    d.sessions = [{ id: "x", at: "2026-01-01T10:05:00.000Z", topic: "travel", didWell: "a", toPractice: "b", newExpression: "c" }];
    expect(recordSessionEnd(d, end())).toBe(false);
    expect(recordSessionEnd(d, end({ id: "s2", startedAt: "2026-01-01T11:00:00.000Z" }))).toBe(true);
  });
  it("names the topic in words", async () => {
    const d = await fresh();
    d.sessions = [];
    recordSessionEnd(d, end({ topic: "pronunciation" }));
    expect(d.sessions[0]!.topic).toBe("pronunciation practice");
  });
});
