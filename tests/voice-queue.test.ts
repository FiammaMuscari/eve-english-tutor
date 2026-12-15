import { describe, expect, it } from "vitest";
import { audioType, readWav, wavToMp3 } from "../agent/lib/mp3";
import { wav16 } from "../agent/lib/tts";
import { fairQueue } from "../agent/lib/voice-queue";

const later = () => new Promise((r) => setTimeout(r, 5));

describe("fair line for voice clips", () => {
  it("makes everyone's first sentence before anyone's second", async () => {
    const q = fairQueue();
    const done: string[] = [];
    const clip = (name: string) => async () => {
      await later();
      done.push(name);
    };
    // Ana's long reply arrives first; Beto's reply a moment later.
    const jobs = [q.add(0, clip("ana-1")), q.add(1, clip("ana-2")), q.add(2, clip("ana-3")), q.add(0, clip("beto-1")), q.add(1, clip("beto-2"))];
    await Promise.all(jobs);
    expect(done).toEqual(["ana-1", "beto-1", "ana-2", "beto-2", "ana-3"]);
  });

  it("drops clips of a reply that was interrupted", async () => {
    const q = fairQueue();
    const made: string[] = [];
    const stop = new AbortController();
    const first = q.add(0, async () => {
      await later();
      made.push("other");
    });
    const cut = q.add(1, async () => void made.push("cut"), stop.signal).then(() => "made", () => "dropped");
    stop.abort();
    await first;
    expect(await cut).toBe("dropped");
    expect(made).toEqual(["other"]);
    expect(q.waiting).toBe(0);
  });

  it("runs two at a time when the GPU is there", async () => {
    let busy = 0;
    let most = 0;
    const q = fairQueue(() => 2);
    const job = async () => {
      most = Math.max(most, ++busy);
      await later();
      busy--;
    };
    await Promise.all([q.add(0, job), q.add(0, job), q.add(0, job)]);
    expect(most).toBe(2);
  });
});

describe("voice as MP3", () => {
  const second = new Float32Array(24_000).map((_, i) => Math.sin(i / 10) * 0.5);

  it("reads back the WAV Flamingo makes", () => {
    const pcm = readWav(wav16(second, 24_000))!;
    expect(pcm.rate).toBe(24_000);
    expect(pcm.samples.length).toBe(24_000);
  });

  it("is about ten times smaller than the WAV", async () => {
    const wav = wav16(second, 24_000);
    const mp3 = await wavToMp3(wav);
    expect(audioType(mp3)).toBe("audio/mpeg");
    expect(audioType(wav)).toBe("audio/wav");
    expect(mp3.byteLength).toBeLessThan(wav.byteLength / 8);
    expect(mp3.byteLength).toBeGreaterThan(3_000);
  });

  it("passes through anything that isn't a WAV", async () => {
    const odd = new Uint8Array([1, 2, 3, 4]).buffer;
    expect(await wavToMp3(odd)).toBe(odd);
  });
});
