import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { talkable } from "../agent/lib/fresh";
import { soundTips } from "../agent/lib/sounds";
import {
  learnAbout,
  progressSummary,
  readData,
  recordSpeech,
  recordVocabUse,
  reviewQueue,
  type FlamingoData,
} from "../agent/lib/store";
import { openingAngle, selfRepair, worldNotes } from "../agent/instructions/learner-progress";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "flamingo-personal-"));
  process.env.FLAMINGO_DATA_DIR = dir;
  process.env.FLAMINGO_TIMEZONE = "America/Argentina/Buenos_Aires";
});
afterAll(() => rm(dir, { recursive: true, force: true }));

const fresh = async (): Promise<FlamingoData> => structuredClone(await readData());
const noon = (day: string) => `${day}T15:00:00.000Z`; // midday in Buenos Aires

describe("getting to know the learner", () => {
  it("remembers their world and interests, the latest job winning", async () => {
    const d = await fresh();
    learnAbout(d, { world: "professional kitchen (line cook)", interests: ["football", "Baking"] });
    learnAbout(d, { world: "", interests: ["football", "baking", "K-dramas"] });
    expect(d.about).toEqual({ world: "professional kitchen (line cook)", interests: ["football", "Baking", "K-dramas"] });
    learnAbout(d, { world: "software development" });
    expect(d.about.world).toBe("software development");
    expect(progressSummary(d).about.world).toBe("software development");
  });

  it("ignores empty answers from the model and keeps the newest eight interests", async () => {
    const d = await fresh();
    learnAbout(d, { world: "nursing" });
    for (const w of ["none", "Unknown", "N/A", "not mentioned", "  "]) learnAbout(d, { world: w });
    expect(d.about.world).toBe("nursing");
    learnAbout(d, { interests: Array.from({ length: 12 }, (_, i) => `hobby ${i}`) });
    expect(d.about.interests).toHaveLength(8);
    expect(d.about.interests.at(-1)).toBe("hobby 11");
  });

  it("reads progress saved before this existed", async () => {
    const d = await fresh();
    delete (d as Partial<FlamingoData>).about;
    expect(progressSummary(d).about).toEqual({ world: "", interests: [] });
    learnAbout(d, { interests: ["chess"] });
    expect(d.about.interests).toEqual(["chess"]);
  });

  it("tells Flamingo to speak from their world", () => {
    const notes = worldNotes({ world: "professional kitchen", interests: ["football"] }).join("\n");
    expect(notes).toMatch(/Their world: professional kitchen/);
    expect(notes).toMatch(/slang/);
    expect(notes).toMatch(/They're into: football/);
    expect(worldNotes({ world: "", interests: [] })).toEqual([]);
  });

  it("opens by finding out what they do, or from their world once known", () => {
    expect(openingAngle({ world: "", interests: [] }, 0.1)).toMatch(/what they do/);
    expect(openingAngle({ world: "nursing", interests: [] }, 0.1)).toMatch(/their world \(nursing\)/);
    expect(openingAngle({ world: "nursing", interests: ["chess"] }, 0.9)).toMatch(/chess/);
    expect(openingAngle({ world: "nursing", interests: [] }, 0.5)).not.toMatch(/nursing|what they do/);
  });
});

describe("self-repair prompts for repeated mistakes", () => {
  it("only for a kind of mistake made three times or more", () => {
    expect(selfRepair([{ category: "verb-tense", count: 2 }])).toBeNull();
    const line = selfRepair([{ category: "verb-tense", count: 5 }, { category: "article", count: 4 }])!;
    expect(line).toMatch(/verb tenses/);
    expect(line).toMatch(/don't give the fix/);
  });

  it("never for pronunciation or the catch-all category", () => {
    expect(selfRepair([{ category: "other", count: 9 }, { category: "pronunciation", count: 9 }])).toBeNull();
    expect(selfRepair([{ category: "other", count: 9 }, { category: "preposition", count: 3 }])).toMatch(/prepositions/);
  });
});

describe("spaced review of hard words and taught expressions", () => {
  it("a missed word is due at once; said clearly, it comes back tomorrow, then later", async () => {
    const d = await fresh();
    recordSpeech(d, 0.6, ["three"], noon("2026-12-01"));
    expect(reviewQueue(d, "2026-12-01").words).toEqual(["three"]);
    recordSpeech(d, 0.9, [], noon("2026-12-01"), ["i", "have", "three", "cats"]);
    expect(reviewQueue(d, "2026-12-01").words).toEqual([]);
    expect(reviewQueue(d, "2026-12-02").words).toEqual(["three"]);
    recordSpeech(d, 0.9, [], noon("2026-12-02"), ["three"]);
    expect(reviewQueue(d, "2026-12-04").words).toEqual([]);
    expect(reviewQueue(d, "2026-12-05").words).toEqual(["three"]);
  });

  it("three spaced recalls and the word is learned: it leaves the list, until it's missed again", async () => {
    const d = await fresh();
    recordSpeech(d, 0.6, ["very"], noon("2026-12-01"));
    for (const day of ["2026-12-01", "2026-12-02", "2026-12-05"]) recordSpeech(d, 0.9, [], noon(day), ["very"]);
    expect(reviewQueue(d, "2026-12-30").learned).toBe(1);
    expect(progressSummary(d).hardWords).toEqual([]);
    recordSpeech(d, 0.5, ["very"], noon("2026-12-30"));
    expect(progressSummary(d).hardWords.map((w) => w.word)).toEqual(["very"]);
    expect(reviewQueue(d, "2026-12-30")).toMatchObject({ words: ["very"], learned: 0 });
  });

  it("a word both unclear and in the sentence counts as a miss", async () => {
    const d = await fresh();
    recordSpeech(d, 0.6, ["think"], noon("2026-12-01"), ["i", "think", "so"]);
    expect(d.pronunciation[0]).toMatchObject({ word: "think", count: 1, box: 0, due: "2026-12-01" });
  });

  it("using a taught expression moves its review on, and only due ones are listed", async () => {
    const d = await fresh();
    const item = (term: string) => ({ id: term, at: "", term, meaning: "un significado", example: "" });
    d.vocab = [item("call it a day"), item("swamped"), item("on the fence")];
    expect(reviewQueue(d, "2026-12-01").vocab.map((v) => v.term)).toEqual(["call it a day", "swamped", "on the fence"]);
    expect(recordVocabUse(d, "I'm swamped so let's call it a day", noon("2026-12-01"))).toBe(2);
    expect(reviewQueue(d, "2026-12-01").vocab.map((v) => v.term)).toEqual(["on the fence"]);
    expect(reviewQueue(d, "2026-12-02").due).toBe(3);
  });
});

describe("tips come in order of what makes you understood", () => {
  it("a vowel or a v before the th", () => {
    expect(soundTips("thieves")[0]).toMatch(/^v:/);
    expect(soundTips("teeth")[0]).toMatch(/ee\/ea larga/);
    expect(soundTips("think")[0]).toMatch(/^i corta/);
    expect(soundTips("think")[1]).toMatch(/^th:/);
  });

  it("knows the cup vowel and the y", () => {
    expect(soundTips("cup")[0]).toMatch(/^u corta/);
    expect(soundTips("lunch")[0]).toMatch(/^u corta/);
    expect(soundTips("put").some((t) => /u corta/.test(t))).toBe(false);
    expect(soundTips("yes")[0]).toMatch(/^y al inicio/);
  });
});

describe("something current to talk about", () => {
  it("keeps films, series, music, games and sport; drops news, politics and deaths", () => {
    const picked = talkable([
      { normalizedtitle: "Frank Miller", description: "American writer, artist and director (1957–2026)" },
      { normalizedtitle: "Killing of Someone", description: "2026 killing in Brooklyn" },
      { normalizedtitle: "Some Politician", description: "American politician and activist (born 1989)" },
      { normalizedtitle: "Deaths in 2026", description: "" },
      { normalizedtitle: "Ramayana (2026 film)", description: "Indian film by Nitesh Tiwari" },
      { normalizedtitle: "Avengers: Doomsday", description: "Upcoming Marvel Studios film" },
      { normalizedtitle: "List of highest-grossing Indian films", description: "List of films" },
      { normalizedtitle: "War Movie", description: "2026 war film about a massacre" },
      { normalizedtitle: "Stranger Things", description: "American television series" },
    ]);
    expect(picked).toEqual(["Ramayana (2026 film)", "Avengers: Doomsday (Upcoming Marvel Studios film)", "Stranger Things (American television series)"]);
  });

  it("returns at most four", () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ normalizedtitle: `Show ${i}`, description: "TV series" }));
    expect(talkable(many)).toHaveLength(4);
  });
});

describe("the expressions to learn stay tidy", () => {
  const v = (term: string, meaning: string, extra: object = {}) => ({ id: term, at: "", term, meaning, example: "", ...extra });

  it("puts English and Spanish back on their sides, and drops the learner's own wrong sentence", async () => {
    const { cleanVocab } = await import("../agent/lib/store");
    const tidy = cleanVocab(
      [
        v("It costs me a lot to speak quickly", "me cuesta mucho hablar rápido"),
        v("Me cuesta mucho hablar rápido", "I find it hard to speak quickly"),
        v("It's great to meet you", "Es genial conocerte"),
      ],
      [],
    );
    expect(tidy.map((t) => [t.term, t.meaning])).toEqual([
      ["I find it hard to speak quickly", "Me cuesta mucho hablar rápido"],
      ["It's great to meet you", "Es genial conocerte"],
    ]);
  });

  it("drops a term that is one of their logged mistakes, or Spanish on both sides", async () => {
    const { cleanVocab } = await import("../agent/lib/store");
    const tidy = cleanVocab(
      [v("I go yesterday", "fui ayer"), v("tengo hambre", "tener ganas de comer"), v("call it a day", "terminar por hoy")],
      [{ original: "I go yesterday." }],
    );
    expect(tidy.map((t) => t.term)).toEqual(["call it a day"]);
  });

  it("merges twins, keeping the corrected wording and the review already done", async () => {
    const { cleanVocab } = await import("../agent/lib/store");
    const tidy = cleanVocab([
      v("I struggle to speak fast", "me cuesta hablar rápido", { box: 2, due: "2026-12-20" }),
      v("Me cuesta hablar rápido", "I find it hard to speak fast"),
      v("Swamped", "con muchísimo trabajo"),
      v("swamped", "desbordado"),
      v("awesome", "genial"),
      v("great", "genial"),
    ]);
    expect(tidy.map((t) => t.term)).toEqual(["I find it hard to speak fast", "swamped", "awesome", "great"]);
    expect(tidy[0]).toMatchObject({ box: 2, due: "2026-12-20" });
  });

  it("drops entries explained in English, and bare sounds", async () => {
    const { cleanVocab } = await import("../agent/lib/store");
    const tidy = cleanVocab([
      v("croissants", "a type of buttery pastry, often eaten with coffee"),
      v("th", "the sound made by placing the tongue between the teeth, as in 'three' or 'think'."),
      v("lemme", "let me"),
      v("developer", "desarrollador"),
      v("on foot", "ir a pie"),
      v("play it by ear", "improvisar o ver qué pasa según la situación"),
      v("I've eaten", "he comido"),
    ]);
    expect(tidy.map((t) => t.term)).toEqual(["developer", "on foot", "play it by ear", "I've eaten"]);
  });

  it("tells Spanish from English", async () => {
    const { looksSpanish, looksEnglish } = await import("../agent/lib/store");
    for (const s of ["let me", "a type of pastry", "the sound made by the tongue"]) expect(looksEnglish(s), s).toBe(true);
    for (const s of ["desarrollador", "ir a pie", "me gusta", "he comido", "terminar por hoy", "relajarse"]) expect(looksEnglish(s), s).toBe(false);
    expect(looksSpanish("me gusta")).toBe(true);
    expect(looksSpanish("my son")).toBe(false);
    for (const s of ["Me cuesta mucho hablar rápido", "Es genial conocerte", "terminar por hoy", "¿cómo estás?"]) expect(looksSpanish(s), s).toBe(true);
    for (const s of ["It costs me a lot", "It's great to meet you", "call it a day", "swamped", "no cap"]) expect(looksSpanish(s), s).toBe(false);
  });
});
