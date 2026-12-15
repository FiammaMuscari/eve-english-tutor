import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cachedClip, clipKey, saveClip, trim } from "../agent/lib/voice-cache";

let dir = "";
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "voice-cache-"));
  process.env.FLAMINGO_DATA_DIR = dir;
});
afterEach(async () => {
  delete process.env.FLAMINGO_DATA_DIR;
  await rm(dir, { recursive: true, force: true });
});

const clip = (n: number, size = 100) => new Uint8Array(size).fill(n).buffer;

describe("voice cache on disk", () => {
  it("gives back a saved clip, byte for byte", async () => {
    const key = clipKey("en", "af_heart", 1, "Nice! What did you buy there?");
    expect(await cachedClip(key)).toBeNull();
    await saveClip(key, clip(7));
    const back = await cachedClip(key);
    expect(new Uint8Array(back!)).toEqual(new Uint8Array(clip(7)));
  });

  it("keeps voice, speed and language apart", async () => {
    await saveClip(clipKey("en", "af_heart", 1, "Hello"), clip(1));
    expect(await cachedClip(clipKey("en", "af_heart", 0.8, "Hello"))).toBeNull();
    expect(await cachedClip(clipKey("en", "am_adam", 1, "Hello"))).toBeNull();
    expect(await cachedClip(clipKey("es", "af_heart", 1, "Hello"))).toBeNull();
  });

  it("trims the least recently used clips beyond the limit", async () => {
    for (let i = 0; i < 5; i++) {
      await saveClip(clipKey("en", "af_heart", 1, `line ${i}`), clip(i));
      await new Promise((r) => setTimeout(r, 15));
    }
    await cachedClip(clipKey("en", "af_heart", 1, "line 0")); // used again: stays
    await new Promise((r) => setTimeout(r, 50));
    await trim(250); // room for two 100-byte clips
    expect(await readdir(path.join(dir, "voice-cache"))).toHaveLength(2);
    expect(await cachedClip(clipKey("en", "af_heart", 1, "line 0"))).not.toBeNull();
    expect(await cachedClip(clipKey("en", "af_heart", 1, "line 4"))).not.toBeNull();
  });
});
