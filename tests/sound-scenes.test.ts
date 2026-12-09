import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isScene, SCENES } from "../agent/lib/scenes";
import { sentences } from "../web/sentences";
import { DEFAULT_SOUND, parseSound, SPEEDS, VOICES } from "../web/sound";

describe("scenes", () => {
  it("has one skill file per scene, and one scene per skill file", () => {
    const files = readdirSync("agent/skills").map((f) => f.replace(/\.ts$/, ""));
    expect(files.sort()).toEqual(Object.keys(SCENES).sort());
  });

  it("covers every topic the app offers", () => {
    for (const topic of ["pronunciation", "small-talk", "work", "travel", "restaurant"]) expect(isScene(topic)).toBe(true);
  });

  it("rejects unknown or empty topics", () => {
    for (const bad of ["", null, undefined, "toString", "__proto__", "cooking"]) expect(isScene(bad)).toBe(false);
  });

  it("gives every scene a description and real content", () => {
    for (const [name, scene] of Object.entries(SCENES)) {
      expect(scene.description.length, name).toBeGreaterThan(30);
      expect(scene.content, name).toMatch(/^# .+ mode\n/);
    }
  });
});

describe("sound settings", () => {
  it("falls back to the defaults for missing or broken values", () => {
    expect(parseSound(null)).toEqual(DEFAULT_SOUND);
    expect(parseSound("nope")).toEqual(DEFAULT_SOUND);
    expect(parseSound({ quality: "loud", voice: "xx_robot", speed: "fast", volume: Number.NaN })).toEqual(DEFAULT_SOUND);
  });

  it("keeps valid choices", () => {
    expect(parseSound({ quality: "fast", voice: "bm_george", speed: 0.8, volume: 0.4 })).toEqual({
      quality: "fast",
      voice: "bm_george",
      speed: 0.8,
      volume: 0.4,
    });
  });

  it("clamps speed and volume", () => {
    expect(parseSound({ speed: 9, volume: 3 })).toMatchObject({ speed: 1.5, volume: 1 });
    expect(parseSound({ speed: 0, volume: -1 })).toMatchObject({ speed: 0.5, volume: 0 });
  });

  it("offers only Kokoro voice ids and sane speeds", () => {
    for (const v of VOICES) expect(v.id).toMatch(/^[ab][fm]_[a-z]+$/);
    for (const sp of SPEEDS) expect(parseSound({ speed: sp.value }).speed).toBe(sp.value);
    expect(SPEEDS.some((sp) => sp.value === DEFAULT_SOUND.speed)).toBe(true);
  });
});

describe("sentences (Kokoro clips)", () => {
  it("splits a reply into sentences", () => {
    expect(sentences("Welcome to the hotel. Do you have a reservation?")).toEqual([
      "Welcome to the hotel.",
      "Do you have a reservation?",
    ]);
  });

  it("glues tiny bits to the next sentence", () => {
    expect(sentences("Nice! You said it very clearly this time.")).toEqual(["Nice! You said it very clearly this time."]);
  });

  it("cuts a long first sentence at its first comma, so speech starts sooner", () => {
    const parts = sentences(
      "Welcome to the British Airways check-in desk, could I have your passport and see where you are flying today? Thanks.",
    );
    expect(parts[0]).toBe("Welcome to the British Airways check-in desk,");
    expect(parts[1]).toMatch(/^could I have your passport/);
    expect(parts.join(" ")).toBe(
      "Welcome to the British Airways check-in desk, could I have your passport and see where you are flying today? Thanks.",
    );
  });

  it("leaves a long first sentence whole when there's no early comma", () => {
    const long = "This sentence keeps going for quite a while without any pause in it at all, really.";
    expect(sentences(long)).toEqual([long]);
  });

  it("cuts a medium first sentence at an early comma", () => {
    expect(sentences("Okay, imagine you just landed in London for the first time.")).toEqual([
      "Okay, imagine you just landed in London for the first time.",
    ]);
    expect(sentences("Welcome to the Grand Hotel, do you have a reservation with us?")).toEqual([
      "Welcome to the Grand Hotel,",
      "do you have a reservation with us?",
    ]);
  });

  it("grows clips gradually, so each is ready before the one before ends", () => {
    const text =
      "Great answer. When you travel abroad for work, it really helps to learn a few polite phrases, because people notice the effort and they relax.";
    const parts = sentences(text);
    expect(parts.join(" ")).toBe(text);
    expect(parts.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < parts.length; i++)
      expect(parts[i]!.length).toBeLessThanOrEqual(Math.max(70, parts[i - 1]!.length * 1.4));
  });

  it("leaves a long clip whole when it has no comma to cut at", () => {
    const text = "Hi. This one goes on and on without a single comma for quite a long while indeed.";
    expect(sentences(text)).toEqual(["Hi. This one goes on and on without a single comma for quite a long while indeed."]);
  });

  it("never loses text", () => {
    const text = "Okay. So, tell me: where would you go, if money were no problem at all, and why that place?";
    expect(sentences(text).join(" ")).toBe(text);
  });
});
