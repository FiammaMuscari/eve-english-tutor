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
    expect(miss.marks[1]).toBeNull();
    expect(miss.confusions?.[0]).toMatchObject({ target: "ship", heard: "sheep", id: "i-ee" });
  });
});
