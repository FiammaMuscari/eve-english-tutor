import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PHRASES } from "../agent/lib/phrases";
import { cleanForSpeech, LOCAL_PHRASES, PRACTICE_INTROS } from "../web/lines";
import recorded from "../web/voice-clips.json";

const dir = path.resolve(__dirname, "../public/voice");
const clips = recorded.clips as Record<string, string>;

/**
 * Flamingo's fixed lines are recorded ahead of time (scripts/make-voice.mjs), so they play at
 * once. These tests fail when the phrase bank changes and the recordings weren't made again:
 * run `node scripts/make-voice.mjs`.
 */
describe("recorded voice", () => {
  it("has a recording for every practice phrase, fallback phrase and opening line", () => {
    const lines = [...PRACTICE_INTROS, ...LOCAL_PHRASES, ...PHRASES.map((p) => p.text)].map(cleanForSpeech);
    const missing = lines.filter((line) => !clips[line]);
    expect(missing, "run: node scripts/make-voice.mjs").toEqual([]);
  });

  it("every recording is a real WAV file, and no file is left over", () => {
    const files = new Set(Object.values(clips));
    for (const file of files) {
      const full = path.join(dir, file);
      expect(existsSync(full), file).toBe(true);
      expect(statSync(full).size, file).toBeGreaterThan(10_000);
    }
    expect(readdirSync(dir).filter((f) => !files.has(f))).toEqual([]);
  });

  it("is made with the app's default voice and speed", async () => {
    const { DEFAULT_SOUND } = await import("../web/sound");
    expect(recorded.voice).toBe(DEFAULT_SOUND.voice);
    expect(recorded.speed).toBe(DEFAULT_SOUND.speed);
  });

  it("the app's own phrases are practice phrases Flamingo already knows", () => {
    const bank = new Set(PHRASES.map((p) => p.text));
    for (const p of LOCAL_PHRASES) expect(bank.has(p), p).toBe(true);
  });
});
