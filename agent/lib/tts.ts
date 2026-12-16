/**
 * Kokoro text-to-speech inside the app's own server function, for the deployed app (and as a
 * fallback on a PC without the voice server). Every device gets the same studio-like voice for
 * free: the phone only downloads small audio clips, the server does the work.
 *
 * - Full-precision model: on a server CPU it's several times faster than the 8-bit one
 *   (~0.4 s of work per second of speech on one core), so a sentence is ready before the
 *   previous one finishes playing.
 * - Loaded once per server instance, kept warm by /tts-warm when the app opens.
 * - One synthesis at a time (the model isn't safe to share between calls), and recent clips are
 *   remembered: replays, cheers and practice phrases come back instantly.
 */
import type { KokoroTTS } from "kokoro-js";
import { spanishSounds } from "./spanish-sounds";

const MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";
type Voice = Parameters<KokoroTTS["generate"]>[1] extends { voice?: infer V } | undefined ? V : string;

let model: Promise<KokoroTTS> | null = null;

/** Loads the model (downloads it on a cold server: ~310 MB from Hugging Face, a few seconds). */
export function loadKokoro() {
  // Never on Vercel: Kokoro's CPU work is what paused the account (see agent/channels/flamingo.ts).
  if (process.env.VERCEL) return Promise.reject(new Error("Kokoro never runs on Vercel"));
  model ??= (async () => {
    const [{ KokoroTTS }, { env }] = await Promise.all([import("kokoro-js"), import("@huggingface/transformers")]);
    // node_modules is read-only on Vercel: keep the downloaded model in the writable temp dir.
    env.cacheDir = process.env.VERCEL ? "/tmp/hf-cache" : ".data/hf-cache";
    await provideVoiceFiles();
    return KokoroTTS.from_pretrained(MODEL, { dtype: "fp32", device: "cpu" });
  })();
  model.catch(() => {
    model = null; // try again on the next request
  });
  return model;
}

/**
 * kokoro-js reads each voice from `node_modules/kokoro-js/voices/<voice>.bin` with fs/promises,
 * and the deployed function doesn't include that folder (nothing imports the files, so the
 * bundler leaves them out). When one is missing, fetch it once from the model's Hugging Face repo
 * (~0.5 MB) and keep it in the temp dir. Every other file read passes straight through.
 */
const VOICE_FILE = /[\\/]kokoro-js[\\/]voices[\\/]([a-z]{2}_[a-z]+)\.bin$/;
let voicesPatched = false;
async function provideVoiceFiles() {
  if (voicesPatched) return;
  voicesPatched = true;
  const [{ default: fsp }, { tmpdir }, { join }] = await Promise.all([
    import("node:fs/promises"),
    import("node:os"),
    import("node:path"),
  ]);
  const readFile = fsp.readFile.bind(fsp);
  const dir = join(tmpdir(), "kokoro-voices");
  fsp.readFile = (async (path: Parameters<typeof readFile>[0], ...rest: unknown[]) => {
    const voice = typeof path === "string" ? VOICE_FILE.exec(path)?.[1] : undefined;
    const read = () => (readFile as (...args: unknown[]) => Promise<unknown>)(path, ...rest);
    if (!voice) return read();
    try {
      return await read();
    } catch {
      const cached = join(dir, `${voice}.bin`);
      const saved = await readFile(cached).catch(() => null);
      if (saved) return Buffer.from(saved.buffer.slice(saved.byteOffset, saved.byteOffset + saved.byteLength));
      const res = await fetch(`https://huggingface.co/${MODEL}/resolve/main/voices/${voice}.bin`);
      if (!res.ok) throw new Error(`Couldn't download the ${voice} voice (${res.status})`);
      const bytes = await res.arrayBuffer();
      await fsp.mkdir(dir, { recursive: true });
      await fsp.writeFile(cached, new Uint8Array(bytes)).catch(() => {});
      return Buffer.from(bytes); // kokoro-js reads `.buffer`: this one is exactly the file
    }
  }) as typeof fsp.readFile;
}

export const isVoiceId =(voice: unknown): voice is string => typeof voice === "string" && /^[a-z]{2}_[a-z]+$/.test(voice);
export const clampSpeed = (speed: unknown) =>
  typeof speed === "number" && Number.isFinite(speed) ? Math.min(1.5, Math.max(0.5, speed)) : 1;

const CACHE_LIMIT = 300;
const cache = new Map<string, ArrayBuffer>();
let queue: Promise<unknown> = Promise.resolve();

/**
 * 16-bit PCM WAV: half the size of the 32-bit float WAV Kokoro writes, with no audible difference
 * for speech (a 3-second line is ~140 KB on mobile data).
 */
export function wav16(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // bytes per second
  view.setUint16(32, 2, true); // bytes per frame
  view.setUint16(34, 16, true); // bits per sample
  ascii(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buffer;
}

/**
 * Spanish, for learners of Spanish. The Kokoro model speaks it and ships Spanish voices, but
 * kokoro-js only turns ENGLISH text into sounds (and its phonemizer carries English data only).
 * So the text becomes sounds with our own rules (spanish-sounds.ts) and goes to the model
 * directly. Same studio-like voice family as the English one, still free and inside this server.
 */
export const SPANISH_VOICE = "ef_dora";

/** One clip as WAV (24 kHz mono). `lang` "es" speaks Spanish with the Spanish voice. */
export function synthesizeWav(text: string, voice = "af_heart", speed = 1, lang: "en" | "es" = "en"): Promise<ArrayBuffer> {
  if (lang === "es") voice = SPANISH_VOICE;
  const key = `${lang}|${voice}|${speed}|${text}`;
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key); // move to the newest end
    cache.set(key, hit);
    return Promise.resolve(hit);
  }
  const job = queue.then(async () => {
    const tts = await loadKokoro();
    const audio =
      lang === "es"
        ? await tts.generate_from_ids(tts.tokenizer(spanishSounds(text), { truncation: true }).input_ids, {
            voice: voice as Voice,
            speed,
          })
        : await tts.generate(text, { voice: voice as Voice, speed });
    const wav = wav16(audio.audio, audio.sampling_rate);
    cache.set(key, wav);
    if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
    return wav;
  });
  queue = job.catch(() => {});
  return job;
}
