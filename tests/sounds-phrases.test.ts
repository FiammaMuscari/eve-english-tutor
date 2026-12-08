import { describe, expect, it } from "vitest";
import { PHRASES, pickPhrase } from "../agent/lib/phrases";
import { soundTips } from "../agent/lib/sounds";

describe("soundTips: rule-based pronunciation tips", () => {
  it.each([
    ["think", /th: saca la punta/],
    ["the", /th suave/],
    ["very", /^v:/],
    ["school", /sin una «e» antes/],
    ["house", /^h:/],
    ["wanted", /suena «id»/],
    ["worked", /como una «t»/],
    ["played", /como una «d»/],
    ["water", /^w:/],
    ["sheep", /ee\/ea larga/],
  ])("%s gets a tip matching %s", (word, tip) => {
    expect(soundTips(word).some((t) => tip.test(t))).toBe(true);
  });

  it("gives at most two tips, and none for words without a hard sound", () => {
    for (const w of ["through", "strengths", "whether", "jazz"]) expect(soundTips(w).length).toBeLessThanOrEqual(2);
    expect(soundTips("a")).toEqual([]);
  });

  it("knows silent h", () => {
    expect(soundTips("hour").some((t) => t.startsWith("h:"))).toBe(false);
  });
});

describe("pickPhrase", () => {
  it("has a healthy, unique phrase bank", () => {
    expect(PHRASES.length).toBeGreaterThan(30);
    expect(new Set(PHRASES.map((p) => p.text)).size).toBe(PHRASES.length);
    for (const p of PHRASES) if (p.kind === "slang" || p.kind === "idiom") expect(p.meaning, p.text).toBeTruthy();
  });

  it("stays at the learner's level", () => {
    for (let i = 0; i < 50; i++) expect(pickPhrase({ cefr: "A1", hardWords: [] }).level).toBe("A");
    for (let i = 0; i < 50; i++) expect(["B", "C"]).toContain(pickPhrase({ cefr: "C1", hardWords: [] }).level);
  });

  it("avoids recent phrases and respects the requested kinds", () => {
    const recent = PHRASES.filter((p) => p.level === "A").slice(0, 3).map((p) => p.text);
    for (let i = 0; i < 50; i++) expect(recent).not.toContain(pickPhrase({ cefr: "A1", hardWords: [], recent }).text);
    for (let i = 0; i < 30; i++) expect(pickPhrase({ cefr: "B1", hardWords: [], kinds: ["idiom"] }).kind).toBe("idiom");
  });

  it("still returns something when every phrase at the level was used", () => {
    const recent = PHRASES.filter((p) => p.level === "A").map((p) => p.text);
    expect(pickPhrase({ cefr: "A1", hardWords: [], recent })).toBeTruthy();
  });
});
