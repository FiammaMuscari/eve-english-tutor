import { describe, expect, it } from "vitest";
import { compare, PASS, soundsClose } from "../web/practice";

const heard = (text: string) => ({ text, words: text.split(" ").map((word) => ({ word, probability: 0.9 })) });

describe("English practice forgives an accent (the words Spanish speakers blur)", () => {
  it.each([
    ["ship", "sheep"],
    ["very", "berry"],
    ["think", "tink"],
    ["think", "sink"],
    ["three", "tree"],
    ["worked", "work"],
    ["watch", "wash"],
    ["zoo", "sue"],
    ["hello", "ello"],
    ["the", "de"],
    ["visit", "bisit"],
    ["village", "billage"],
    ["depends", "depend"],
    ["yes", "jes"],
  ])("%s ~ %s", (a, b) => {
    expect(soundsClose(a, b)).toBe(true);
  });

  it.each([
    ["morning", "night"],
    ["coffee", "tea"],
    ["ship", "boat"],
    ["big", "small"],
  ])("%s is not %s", (a, b) => {
    expect(soundsClose(a, b)).toBe(false);
  });

  it("a phrase said with a strong accent passes, with the blurred words in amber", () => {
    const a = compare("Very well, I'll visit the village.", heard("berry well I'll bisit de billage"));
    expect(a.score).toBeGreaterThanOrEqual(PASS);
    expect(a.marks.filter((m) => m === 0.65)).toHaveLength(4);
  });

  it("a different phrase still fails", () => {
    expect(compare("Good morning, how are you?", heard("good night see you")).score).toBeLessThan(PASS);
  });

  it("Spanish practice is unchanged: pero is not perro", () => {
    expect(compare("Pero el perro no para.", { text: "pero el pero no para" }, "es").marks[2]).toBeNull();
  });
});
