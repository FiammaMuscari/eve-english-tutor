import { describe, expect, it } from "vitest";
import { compare, grade, isEcho, likeness, norm, PASS, spellOut } from "../web/practice";

const heard = (pairs: [string, number][]) => ({
  text: pairs.map(([w]) => w).join(" "),
  words: pairs.map(([word, probability]) => ({ word, probability })),
});

describe("norm and grade", () => {
  it("compares words by letters only", () => {
    expect(norm("Three,")).toBe("three");
    expect(norm("it's")).toBe("it's");
    expect(norm("¡Hola!")).toBe("hola");
    expect(norm("—")).toBe("");
  });
  it("grades by confidence", () => {
    expect(grade(0.95)).toBe("good");
    expect(grade(0.8)).toBe("good");
    expect(grade(0.6)).toBe("ok");
    expect(grade(0.55)).toBe("ok");
    expect(grade(0.2)).toBe("bad");
  });
});

describe("compare: how an attempt matched the target phrase", () => {
  it("scores a perfect attempt with each word's confidence", () => {
    const a = compare("I think it's three.", heard([["I", 1], ["think", 0.9], ["it's", 0.8], ["three", 0.7]]));
    expect(a.marks).toEqual([1, 0.9, 0.8, 0.7]);
    expect(a.score).toBeCloseTo(0.85);
    expect(a.score).toBeGreaterThanOrEqual(PASS);
  });

  it("marks missed words as null and lowers the score", () => {
    const a = compare("Can I have a glass of water", heard([["Can", 1], ["I", 1], ["have", 1], ["water", 0.9]]));
    expect(a.marks).toEqual([1, 1, 1, null, null, null, 0.9]);
    expect(a.score).toBeLessThan(PASS);
  });

  it("ignores extra words and punctuation, keeps order", () => {
    const a = compare("Have a good weekend!", heard([["um", 0.4], ["have", 0.9], ["a", 0.9], ["really", 0.9], ["good", 0.9], ["weekend", 0.9]]));
    expect(a.marks).toEqual([0.9, 0.9, 0.9, 0.9]);
  });

  it("doesn't count words said in the wrong order twice", () => {
    const a = compare("one two three", heard([["three", 1], ["two", 1], ["one", 1]]));
    expect(a.marks.filter((m) => m !== null)).toHaveLength(1);
  });

  it("uses the sentence clarity when the recognizer gave no per-word scores", () => {
    const a = compare("This is my favorite song", { text: "this is my favorite song", clarity: 0.6 });
    expect(a.marks).toEqual([0.6, 0.6, 0.6, 0.6, 0.6]);
    const b = compare("This is my song", { text: "this is my song" });
    expect(b.score).toBeCloseTo(0.85);
  });

  it("handles an empty attempt and an empty target", () => {
    expect(compare("Hello there", { text: "" }).score).toBe(0);
    expect(compare("", heard([["hello", 1]])).score).toBe(0);
  });

  it("passes at 70% and not below", () => {
    expect(PASS).toBe(0.7);
    const target = "a b c d e f g h i j";
    const said = (n: number) => heard(target.split(" ").slice(0, n).map((w) => [w, 1] as [string, number]));
    expect(compare(target, said(7)).score).toBeGreaterThanOrEqual(PASS);
    expect(compare(target, said(6)).score).toBeLessThan(PASS);
  });
});

describe("isEcho: the mic picking up Flamingo's own voice", () => {
  const said = "What did you have for breakfast this morning?";
  it("flags a transcript that is mostly Flamingo's last line", () => {
    expect(isEcho(said, "what did you have for breakfast")).toBe(true);
    expect(isEcho(said, "What did you have for breakfast this morning")).toBe(true);
  });
  it("lets the learner's real answers through", () => {
    expect(isEcho(said, "I had eggs and coffee this morning")).toBe(false);
    expect(isEcho(said, "breakfast")).toBe(false); // too short to judge
    expect(isEcho(said, "for breakfast I had toast")).toBe(false);
    // Repeating the phrase Flamingo taught, inside a longer line, is practice.
    expect(isEcho("¡Muy bien! En español se dice: hoy estoy muy cansado porque trabajé mucho. ¡Inténtalo!", "hoy estoy muy cansado porque trabajé mucho")).toBe(false);
  });
});

describe("numbers: the mic writes digits, the phrase spells them", () => {
  const heard = (text: string) => ({ text, clarity: 0.9 });
  it("counts \"3:00\" as \"three o'clock\"", () => {
    expect(compare("See you at three o'clock.", heard("See you at 3:00.")).score).toBeGreaterThan(PASS);
    expect(compare("See you at three o’clock.", heard("See you at 3:00")).score).toBeCloseTo(0.9);
  });
  it("spells times, prices, percents, ordinals and plain numbers", () => {
    expect(spellOut("3:30")).toEqual(["three", "thirty"]);
    expect(spellOut("7:05pm")).toEqual(["seven", "oh", "five", "pm"]);
    expect(spellOut("$20")).toEqual(["twenty", "dollars"]);
    expect(spellOut("10%")).toEqual(["ten", "percent"]);
    expect(spellOut("21st")).toEqual(["twenty", "first"]);
    expect(spellOut("1990")).toEqual(["nineteen", "ninety"]);
    expect(spellOut("hello")).toEqual(["hello"]);
  });
  it("a phrase written with digits matches the words said", () => {
    expect(compare("I wake up at 7 am", heard("I wake up at seven am")).score).toBeCloseTo(0.9);
  });
});

describe("the literal ear (wav2vec2 spells what it hears)", () => {
  // Real outputs of Xenova/wav2vec2-base-960h on Flamingo's own voice.
  const literal = (text: string) => ({ text, literal: true as const });
  it("passes a clean phrase even with doubled letters collapsed", () => {
    expect(compare("See you at three o'clock.", literal("se you at thre o'clock")).score).toBeGreaterThan(0.9);
    expect(compare("I would like a cup of coffee, please.", literal("i would like a cup of cofe please")).score).toBeGreaterThan(0.9);
  });
  it("catches what Chrome would have fixed: tree for three, cap for cup, plies for please", () => {
    const a = compare("I would like a cup of coffee, please.", literal("i would like a cap of cofe plies"));
    expect(grade(a.marks[4]!)).toBe("bad"); // cup → cap
    expect(grade(a.marks[7]!)).toBe("bad"); // please → plies
    const b = compare("See you at three o'clock.", literal("se you at tre o'clock"));
    expect(grade(b.marks[3]!)).not.toBe("good"); // three → tre: the th is missing
    expect(likeness("tink", "think")).toBeLessThan(1);
  });
  it("counts a missing word as not said", () => {
    expect(compare("I think it is very nice", literal("i it is nice")).marks).toEqual([0.95, null, 0.95, 0.95, null, 0.95]);
  });
});

describe("the literal ear runs words together", () => {
  const literal = (text: string) => ({ text, literal: true as const });
  it("one heard word can cover two of the phrase's words", () => {
    const a = compare("See you at three o'clock.", literal("se you at threo'clock"));
    expect(a.marks.every((m) => m !== null)).toBe(true);
    expect(a.score).toBeGreaterThan(PASS);
    const b = compare("See you at three o'clock.", literal("se you at treo'clock"));
    expect(grade(b.marks[3]!)).not.toBe("good");
  });
});

describe("compare: said right, written another way", () => {
  const plain = (text: string) => ({ text });
  it("accepts spoken reductions written out", () => {
    expect(compare("I dunno, maybe later.", plain("I don't know maybe later")).score).toBeGreaterThan(0.8);
    expect(compare("I don't know.", plain("I dunno")).score).toBeGreaterThan(0.8);
    expect(compare("I'm gonna grab a coffee.", plain("I'm going to grab a coffee")).score).toBeGreaterThan(0.8);
    expect(compare("Wanna come?", plain("want to come")).score).toBeGreaterThan(0.8);
  });
  it("accepts contractions written in full", () => {
    expect(compare("Where'd you go?", plain("where did you go")).score).toBeGreaterThan(0.8);
    expect(compare("Where'd you go?", plain("where'd you go")).score).toBeGreaterThan(0.8);
    expect(compare("I can't wait.", plain("I cannot wait")).score).toBeGreaterThan(0.8);
    expect(compare("She'll be fine.", plain("she will be fine")).score).toBeGreaterThan(0.8);
  });
  it("treats sound-alikes as the same word", () => {
    expect(compare("I need two tickets.", plain("I need to tickets")).score).toBeGreaterThan(0.8);
    expect(compare("Right here.", plain("write hear")).score).toBeGreaterThan(0.8);
    expect(compare("It's for you.", plain("its four you")).score).toBeGreaterThan(0.8);
  });
  it("reads numbers either way", () => {
    expect(compare("I'm twenty-one.", plain("I'm 21")).score).toBeGreaterThan(0.8);
    expect(compare("See you at three o'clock.", plain("see you at 3 oclock")).score).toBeGreaterThan(0.8);
    expect(compare("It costs 5 dollars.", plain("it costs five dollars")).score).toBeGreaterThan(0.8);
  });
  it("still catches a wrong word", () => {
    expect(compare("I need two tickets.", plain("I need the tickets")).marks[2]).toBeNull();
    expect(compare("Where'd you go?", plain("we do go")).score).toBeLessThan(PASS);
  });
});
