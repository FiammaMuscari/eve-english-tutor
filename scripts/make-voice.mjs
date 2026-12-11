// Records Flamingo's fixed lines once with Kokoro (the same model and voice the server uses), so
// the app plays them at once instead of waiting for the server to make them:
//   - every practice phrase (agent/lib/phrases.ts) and the app's own fallback phrases;
//   - the short lines that open Pronunciar ("Repeat after me.").
// Output: public/voice/<hash>.wav and web/voice-clips.json (line → file). Run it again after
// changing the phrase bank: node scripts/make-voice.mjs  (lines already recorded are kept).
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cleanForSpeech, LOCAL_PHRASES, PRACTICE_INTROS } from "../web/lines.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VOICE = "af_heart"; // the app's default voice and speed (web/sound.ts): other choices are made live
const SPEED = 1;
const outDir = path.join(root, "public", "voice");

const bank = await readFile(path.join(root, "agent", "lib", "phrases.ts"), "utf8");
const phrases = [...bank.matchAll(/\{ text: "((?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`));
if (phrases.length < 30) throw new Error(`Only ${phrases.length} phrases found in agent/lib/phrases.ts: did its format change?`);
const lines = [...new Set([...PRACTICE_INTROS, ...LOCAL_PHRASES, ...phrases].map(cleanForSpeech))];

/** 16-bit PCM WAV, like agent/lib/tts.ts. */
function wav16(samples, sampleRate) {
  const buffer = Buffer.alloc(44 + samples.length * 2);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + samples.length * 2, 4);
  buffer.write("WAVEfmt ", 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE(Math.round(s < 0 ? s * 0x8000 : s * 0x7fff), 44 + i * 2);
  }
  return buffer;
}

await mkdir(outDir, { recursive: true });
const fileOf = (line) => `${createHash("sha1").update(`${VOICE}|${SPEED}|${line}`).digest("hex").slice(0, 12)}.wav`;
const clips = {};
let tts = null;
let made = 0;
for (const line of lines) {
  const file = fileOf(line);
  clips[line] = file;
  if (await stat(path.join(outDir, file)).catch(() => null)) continue;
  if (!tts) {
    const [{ KokoroTTS }, { env }] = await Promise.all([import("kokoro-js"), import("@huggingface/transformers")]);
    env.cacheDir = path.join(root, ".data", "hf-cache");
    tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "fp32", device: "cpu" });
  }
  const audio = await tts.generate(line, { voice: VOICE, speed: SPEED });
  await writeFile(path.join(outDir, file), wav16(audio.audio, audio.sampling_rate));
  made++;
  if (made % 10 === 0) console.log(`${made} recorded…`);
}
// Recordings of lines that no longer exist go away.
const keep = new Set(Object.values(clips));
for (const f of await readdir(outDir)) if (f.endsWith(".wav") && !keep.has(f)) await rm(path.join(outDir, f));
await writeFile(path.join(root, "web", "voice-clips.json"), `${JSON.stringify({ voice: VOICE, speed: SPEED, clips }, null, 1)}\n`);
let bytes = 0;
for (const f of keep) bytes += (await stat(path.join(outDir, f))).size;
console.log(`${lines.length} lines (${made} new), ${(bytes / 1e6).toFixed(1)} MB in public/voice`);
