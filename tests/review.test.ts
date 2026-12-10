import { describe, expect, it } from "vitest";
import { addDays, dueOn, INTERVALS, isDue, isLearned, recall, usedTerm, type Reviewable } from "../agent/lib/review";

describe("spaced review", () => {
  it("new and legacy items are due right away", () => {
    expect(isDue({}, "2026-12-09")).toBe(true);
    expect(isDue({ due: "2026-12-10" }, "2026-12-09")).toBe(false);
  });

  it("each recall on a due day pushes the next review further away", () => {
    const item: Reviewable = {};
    let day = "2026-12-01";
    const gaps: number[] = [];
    for (let i = 0; i < 7; i++) {
      recall(item, true, day);
      gaps.push(Math.round((Date.parse(item.due!) - Date.parse(day)) / 86_400_000));
      day = item.due!;
    }
    expect(gaps).toEqual([1, 3, 7, 14, 30, 30, 30]);
    expect(item.box).toBe(INTERVALS.length);
  });

  it("saying it again before it's due changes nothing", () => {
    const item: Reviewable = {};
    recall(item, true, "2026-12-01");
    recall(item, true, "2026-12-01");
    recall(item, true, "2026-12-01");
    expect(item).toEqual({ box: 1, due: "2026-12-02" });
  });

  it("a miss sends it back to the start, due at once", () => {
    const item: Reviewable = { box: 4, due: "2027-01-01" };
    recall(item, false, "2026-12-09");
    expect(item).toEqual({ box: 0, due: "2026-12-09" });
    expect(isLearned(item)).toBe(false);
  });

  it("is learned after three spaced recalls", () => {
    const item: Reviewable = {};
    recall(item, true, "2026-12-01");
    recall(item, true, "2026-12-02");
    expect(isLearned(item)).toBe(false);
    recall(item, true, "2026-12-05");
    expect(isLearned(item)).toBe(true);
  });

  it("lists what's due, the longest-waiting first", () => {
    const items = [
      { id: "later", due: "2026-12-20" },
      { id: "yesterday", due: "2026-12-08" },
      { id: "new" },
      { id: "last-week", due: "2026-12-02" },
    ];
    expect(dueOn(items, "2026-12-09").map((i) => i.id)).toEqual(["new", "last-week", "yesterday"]);
  });

  it("adds days across months and years", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });
});

describe("usedTerm: did they use the expression?", () => {
  it.each([
    ["Okay let's call it a day", "call it a day", true],
    ["we called it a day at six", "call it a day", true],
    ["I'm looking forward to it!", "look forward to", true],
    ["I gave up", "to give up", false],
    ["I don't want to give up now", "to give up", true],
    ["I'm swamped with work", "swamped", true],
    ["It's a piece of cake", "A piece of cake", true],
    ["I like cake", "a piece of cake", false],
    ["the days are long", "day", true],
    ["today is fine", "day", false],
    ["anything", "", false],
  ])("%s / %s → %s", (text, term, used) => {
    expect(usedTerm(text, term)).toBe(used);
  });
});
