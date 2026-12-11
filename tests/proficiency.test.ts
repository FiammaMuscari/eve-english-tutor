import { describe, expect, it } from "vitest";
import { estimateLevel, mattr, tensesIn, words, type SpeechSample } from "../agent/lib/proficiency";

const say = (texts: string[], mistakes = 0): SpeechSample[] => texts.map((text) => ({ at: "", text, mistakes }));

const BEGINNER = say(
  [
    "I like pizza. I like it.",
    "My name is Ana. I am happy.",
    "I go to work. Work is good.",
    "I have a dog. The dog is big.",
    "I like music. I like my dog.",
    "I am fine. I am good today.",
  ],
  2,
);

const ADVANCED = say([
  "Yesterday I went to the office early because I had a meeting with my new team.",
  "I think that remote work is great, although sometimes I feel a bit lonely at home.",
  "When I was a child, I used to play football with my cousins every weekend.",
  "I have been learning English for two years and I would like to travel to Canada.",
  "If I had more time, I would read more books, which is something I really enjoy.",
  "Honestly, I'm going to try harder this year, since my job depends on it.",
]);

describe("proficiency", () => {
  it("says nothing before the first real sentence", () => {
    for (const little of [[], ["Yes."], ["Okay, thanks."]]) expect(estimateLevel(say(little)).cefr).toBeNull();
  });

  it("gives a provisional level from very little, and says what's left to firm it up", () => {
    const e = estimateLevel(say(["I like pizza.", "Yes, I do."]));
    expect(["A1", "A2"]).toContain(e.cefr);
    expect(e.provisional).toBe(true);
    expect(e.confidence).toBe("baja");
    expect(e.needs.samples).toBe(2);
    expect(e.needs.words).toBeGreaterThan(0);
  });

  it("is no longer provisional with four sentences and forty words", () => {
    expect(estimateLevel(BEGINNER).provisional).toBe(false);
  });

  it("tells a beginner from an advanced speaker", () => {
    const low = estimateLevel(BEGINNER);
    const high = estimateLevel(ADVANCED);
    expect(low.cefr).toMatch(/A1|A2/);
    expect(high.cefr).toMatch(/B1|B2|C1/);
    expect(high.score!).toBeGreaterThan(low.score! + 1);
  });

  it("practicing more with the same English doesn't raise the level", () => {
    const once = estimateLevel(BEGINNER).cefr;
    const lots = estimateLevel([...BEGINNER, ...BEGINNER, ...BEGINNER, ...BEGINNER]);
    expect(lots.cefr).toBe(once);
    expect(lots.confidence).toBe("media");
  });

  it("blends in the tutor's judgments once there are a few", () => {
    const judged = ADVANCED.map((s) => ({ ...s, judged: "A1" as const }));
    const e = estimateLevel(judged);
    expect(e.score!).toBeLessThan(estimateLevel(ADVANCED).score!);
    expect(e.signals.some((s) => s.key === "judged")).toBe(true);
  });

  it("reads the building blocks", () => {
    expect(words("I'm going, aren't I?")).toEqual(["i'm", "going", "aren't", "i"]);
    expect(tensesIn("I went home and I will call you").size).toBeGreaterThanOrEqual(2);
    expect(mattr(["a", "a", "a", "a"])).toBeLessThan(mattr(["a", "b", "c", "d"]));
  });
});
