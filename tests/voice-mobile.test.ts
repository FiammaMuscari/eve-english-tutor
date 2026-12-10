import { describe, expect, it } from "vitest";
import { isMobile } from "../web/device";
import { recognitionMessage } from "../web/voice";
import { Transcript, type RecognitionResult } from "../web/transcript";
import { nextClockRuns, turnPause } from "../web/turn";

describe("speech recognition errors", () => {
  it("explains a blocked mic", () => {
    expect(recognitionMessage("not-allowed")).toMatch(/bloqueado/);
    expect(recognitionMessage("service-not-allowed")).toMatch(/bloqueado/);
  });

  it("explains a busy or missing mic and a missing connection", () => {
    expect(recognitionMessage("audio-capture")).toMatch(/micrófono/);
    expect(recognitionMessage("network")).toMatch(/internet/);
  });

  it("still says something for unknown errors", () => {
    expect(recognitionMessage("bad-grammar")).toBe("Reconocimiento de voz: bad-grammar");
  });
});

describe("device", () => {
  it("is not a phone under Node (tests and CI)", () => {
    expect(isMobile).toBe(false);
  });
});

const res = (transcript: string, isFinal: boolean, confidence = 0.9): RecognitionResult =>
  Object.assign([{ transcript, confidence }], { isFinal });

describe("what the recognizer heard", () => {
  it("keeps a phrase Android never marked final", () => {
    const t = new Transcript();
    t.result([res("the weather", false)]);
    t.result([res("the weather is nice", false)]);
    t.end(); // Android ends the recognizer: no final result
    expect(t.text).toBe("the weather is nice");
  });

  it("adds up phrases across restarts", () => {
    const t = new Transcript();
    t.result([res("I like", false)]);
    t.result([res("I like coffee", true, 0.8)]);
    t.end();
    t.result([res("in the morning", false)]);
    expect(t.text).toBe("I like coffee in the morning");
    t.end();
    expect(t.text).toBe("I like coffee in the morning");
    expect(t.clarity).toBeCloseTo(0.8);
  });

  it("practice keeps the reading closest to the phrase; chat keeps the recognizer's first guess", () => {
    const t = new Transcript();
    const alts = Object.assign(
      [
        { transcript: "I have for brothers", confidence: 0.7 },
        { transcript: "I have four brothers", confidence: 0 },
      ],
      { isFinal: true },
    );
    t.result([alts]);
    t.end();
    expect(t.text).toBe("I have for brothers");
    expect(t.textFor("I have four brothers.")).toBe("I have four brothers");
  });

  it("doesn't count a phrase twice when it turns final", () => {
    const t = new Transcript();
    t.result([res("good morning", false)]);
    t.result([res("good morning", true)]);
    t.end();
    expect(t.text).toBe("good morning");
  });

  it("is empty when nothing was said", () => {
    const t = new Transcript();
    t.end();
    expect(t.text).toBe("");
    expect(t.clarity).toBeUndefined();
  });
});

describe("when you're done talking (hands-free)", () => {
  it("waits longer when the sentence is left hanging", () => {
    expect(turnPause("I went to the park because")).toBeGreaterThan(turnPause("I went to the park yesterday"));
    expect(turnPause("I really like um")).toBe(3600);
    expect(turnPause("My favorite food is the")).toBe(3600);
  });

  it("gives a short start a bit more room", () => {
    expect(turnPause("Yes")).toBeGreaterThan(turnPause("Yes, I love it a lot"));
  });

  it("is quick for a practice phrase, and never ends a turn with nothing said", () => {
    expect(turnPause("Good morning", true)).toBeLessThan(2000);
    expect(turnPause("   ")).toBe(Infinity);
  });

  it("never takes a half-said practice phrase as the answer", () => {
    const phrase = "I would like a cup of coffee, please.";
    expect(turnPause("I would like a cup", phrase)).toBeGreaterThan(3000);
    expect(turnPause("I would like a cup of coffee please", phrase)).toBeLessThan(2000);
    expect(turnPause("I would like a cup of coffee, please, thanks", phrase)).toBeLessThan(2000);
  });
});

describe('"Siguiente" in topic chats: a one-minute clock that never moves the exercise too soon', () => {
  const calm = { topicChat: true, hasExercise: true, mode: "idle" as const, panelOpen: false, translating: false, hidden: false };
  it("ticks only while the exercise just sits there", () => {
    expect(nextClockRuns(calm)).toBe(true);
  });
  it.each([
    ["you're talking", { mode: "listening" as const }],
    ["your words are being read", { mode: "transcribing" as const }],
    ["Flamingo is thinking", { mode: "thinking" as const }],
    ["Flamingo is speaking", { mode: "speaking" as const }],
    ["a panel is open", { panelOpen: true }],
    ['it says "Traduciendo…"', { translating: true }],
    ["the app is in the background", { hidden: true }],
    ["it's free chat or pronunciation", { topicChat: false }],
    ["there's no exercise yet", { hasExercise: false }],
  ])("waits while %s", (_, change) => {
    expect(nextClockRuns({ ...calm, ...change })).toBe(false);
  });
});

describe("voiceGate: your voice against the room", () => {
  it("in a quiet room: speech is voice, silence is quiet", async () => {
    const { voiceGate } = await import("../web/turn");
    const gate = voiceGate();
    for (let i = 0; i < 10; i++) expect(gate.read(0.01)).toBe("quiet");
    expect(gate.read(0.4)).toBe("voice");
    expect(gate.read(0.13)).toBe("voice");
    expect(gate.read(0.09)).toBe("between");
    expect(gate.read(0.02)).toBe("quiet");
  });

  it("with a fan on: the fan is quiet, not voice, and speech still stands out", async () => {
    const { voiceGate } = await import("../web/turn");
    const gate = voiceGate();
    // A steady 0.1 hum: fixed limits (quiet under 0.07) never saw quiet here, so the turn was never sent.
    for (let i = 0; i < 30; i++) gate.read(0.1 + (i % 3) * 0.005);
    expect(gate.read(0.1)).toBe("quiet");
    expect(gate.read(0.16)).toBe("quiet");
    expect(gate.read(0.25)).toBe("between");
    expect(gate.read(0.5)).toBe("voice");
  });

  it("long speech doesn't raise the bar: the gaps between words keep the room's level", async () => {
    const { voiceGate } = await import("../web/turn");
    const gate = voiceGate();
    for (let i = 0; i < 5; i++) gate.read(0.02);
    // Ten seconds of talking, with a short gap every second.
    for (let i = 0; i < 100; i++) gate.read(i % 10 < 2 ? 0.03 : 0.45);
    expect(gate.floor).toBeLessThan(0.05);
    expect(gate.read(0.45)).toBe("voice");
    expect(gate.read(0.03)).toBe("quiet");
  });

  it("a very loud room has a ceiling: shouting distance still counts as voice", async () => {
    const { voiceGate } = await import("../web/turn");
    const gate = voiceGate();
    for (let i = 0; i < 30; i++) gate.read(0.6);
    expect(gate.floor).toBe(0.3);
    expect(gate.read(0.95)).toBe("voice");
  });
});
