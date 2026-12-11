import { describe, expect, it } from "vitest";
import { cleanTranscript } from "../agent/lib/hear";
import { compare } from "../web/practice";

describe("the model as the ear: what its answer says was heard", () => {
  it.each([
    ["the ship is full of sheep", "the ship is full of sheep"],
    ['Transcript: "The sheep is big."', "The sheep is big."],
    ["  im gonna grab a coffee\n wanna come ", "im gonna grab a coffee wanna come"],
    ["(nothing)", ""],
    ["(Silence)", ""],
    ["inaudible", ""],
    ["<think>hmm</think> very well", "very well"],
    ["", ""],
  ])("%j → %j", (raw, text) => {
    expect(cleanTranscript(raw)).toBe(text);
  });

  it("what it writes scores like any other hearing: contractions and missing apostrophes are fine", () => {
    const said = (target: string, text: string) => compare(target, { text, language: "en" });
    expect(said("I'm gonna grab a coffee, wanna come?", "im gonna grab a coffee wanna come").marks.every((m) => m !== null)).toBe(true);
    expect(said("Where'd you put the keys?", "where did you put the keys").marks.every((m) => m !== null)).toBe(true);
    const miss = said("The ship is big.", "the sheep is big");
    expect(miss.marks[1]).toBe(0.65); // amber: accent, not a miss
    expect(miss.confusions?.[0]).toMatchObject({ target: "ship", heard: "sheep", id: "i-ee" });
  });
});

describe("Duolingo-style: the listener's verdict for each word becomes its color and tip", () => {
  const judged = (target: string, verdicts: { verdict: "good" | "unsure" | "bad" | "missing"; heardAs?: string; tip?: string }[], lang: "en" | "es" = "en") =>
    compare(target, { text: "", assessment: verdicts }, lang);

  it("good is green, unsure amber, bad red, missing crossed out", () => {
    const a = judged("The ship is big.", [{ verdict: "good" }, { verdict: "bad", heardAs: "sheep" }, { verdict: "unsure", tip: "más corta" }, { verdict: "missing" }]);
    // "ship" heard as "sheep" is the same word with an accent: amber, not red.
    expect(a.marks).toEqual([0.95, 0.65, 0.7, null]);
    expect(a.score).toBeCloseTo((0.95 + 0.65 + 0.7) / 4);
  });

  it("a word heard as another gets the sound rule's tip; otherwise the listener's own", () => {
    const a = judged("The ship is big.", [{ verdict: "good" }, { verdict: "bad", heardAs: "sheep", tip: "x" }, { verdict: "good" }, { verdict: "unsure", tip: "cierra bien la g final." }]);
    expect(a.confusions?.[0]).toMatchObject({ id: "i-ee", target: "ship" });
    expect(a.confusions?.[1]).toMatchObject({ id: "heard", tip: "«big»: cierra bien la g final." });
  });

  it("the worst word's tip comes first", () => {
    const a = judged("Very well.", [{ verdict: "unsure", tip: "dientes sobre el labio." }, { verdict: "bad", tip: "la l al final." }]);
    expect(a.confusions?.[0]?.target).toBe("well");
  });

  it("an answer that doesn't fit the phrase is ignored: the words are matched as before", () => {
    const a = compare("The ship is big.", { text: "the ship is big", assessment: [{ verdict: "bad" }] });
    expect(a.marks.every((m) => m !== null)).toBe(true);
  });

  it("works for Spanish too", () => {
    const a = judged("Pero el perro no para.", [{ verdict: "good" }, { verdict: "good" }, { verdict: "bad", heardAs: "pero" }, { verdict: "good" }, { verdict: "good" }], "es");
    expect(a.confusions?.[0]).toMatchObject({ id: "es-rr", target: "perro" });
  });
});
