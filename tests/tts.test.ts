import { describe, expect, it } from "vitest";
import { clampSpeed, isVoiceId, wav16 } from "../agent/lib/tts";

describe("wav16", () => {
  const samples = new Float32Array([0, 0.5, -0.5, 1, -1, 2, -2]);
  const wav = wav16(samples, 24000);
  const view = new DataView(wav);
  const ascii = (offset: number, length: number) =>
    String.fromCharCode(...new Uint8Array(wav, offset, length));

  it("writes a valid 16-bit mono PCM header", () => {
    expect(ascii(0, 4)).toBe("RIFF");
    expect(ascii(8, 4)).toBe("WAVE");
    expect(ascii(36, 4)).toBe("data");
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(1); // mono
    expect(view.getUint32(24, true)).toBe(24000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(samples.length * 2);
    expect(wav.byteLength).toBe(44 + samples.length * 2);
  });

  it("converts and clips the samples", () => {
    const pcm = Array.from({ length: samples.length }, (_, i) => view.getInt16(44 + i * 2, true));
    expect(pcm).toEqual([0, 16383, -16384, 32767, -32768, 32767, -32768]);
  });
});

describe("tts input checks", () => {
  it("accepts only Kokoro voice ids", () => {
    expect(isVoiceId("af_heart")).toBe(true);
    expect(isVoiceId("bm_george")).toBe(true);
    for (const bad of ["../etc", "af heart", "", 3, null, "AF_HEART"]) expect(isVoiceId(bad)).toBe(false);
  });

  it("keeps the speed in range", () => {
    expect(clampSpeed(1.15)).toBe(1.15);
    expect(clampSpeed(9)).toBe(1.5);
    expect(clampSpeed(0)).toBe(0.5);
    expect(clampSpeed("fast")).toBe(1);
    expect(clampSpeed(Number.NaN)).toBe(1);
  });
});
