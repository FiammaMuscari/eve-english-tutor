import { describe, expect, it } from "vitest";
import { isStart, parseClarity, parseUnclear, startTopic, stripNotes } from "../agent/lib/markers";

describe("start markers", () => {
  it.each([
    ["[start]", true, null],
    ["[start: travel]", true, "travel"],
    ["[start:work]", true, "work"],
    ["  [start: small-talk]  ", true, "small-talk"],
    ["[start: job-interview]", true, "job-interview"],
  ])("%j is a start marker for topic %j", (text, start, topic) => {
    expect(isStart(text)).toBe(start);
    expect(startTopic(text)).toBe(topic);
  });

  it.each(["start", "[start] hello", "hello [start]", "[Start]", "[start: two words]", ""])(
    "%j is not a start marker",
    (text) => {
      expect(isStart(text)).toBe(false);
      expect(startTopic(text)).toBeNull();
    },
  );
});

describe("speech check notes", () => {
  const msg = "I think it's three.\n\n[Speech check: clarity 82%; unclear words: thought (32%), three (40%)]";

  it("reads the clarity as 0..1", () => {
    expect(parseClarity(msg)).toBe(0.82);
    expect(parseClarity("I typed this")).toBeNull();
  });

  it("reads each unclear word with its confidence, lowercased and cleaned", () => {
    expect(parseUnclear(msg)).toEqual([
      { word: "thought", confidence: 0.32 },
      { word: "three", confidence: 0.4 },
    ]);
    expect(parseUnclear("[Speech check: clarity 70%; unclear words: Thought, (20%), I (10%)]")).toEqual([]);
    expect(parseUnclear("[Speech check: clarity 90%; unclear words: Weather! (51%)]")).toEqual([
      { word: "weather", confidence: 0.51 },
    ]);
  });

  it("returns no words when the note has none, or there is no note", () => {
    expect(parseUnclear("[Speech check: clarity 95%]")).toEqual([]);
    expect(parseUnclear("no note at all")).toEqual([]);
  });

  it("strips the app's notes so only what the learner said remains", () => {
    expect(stripNotes(msg)).toBe("I think it's three.");
    expect(stripNotes('Hola [I said this in Spanish. English translation: "Hi"]')).toBe("Hola");
  });
});
