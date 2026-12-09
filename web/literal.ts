/**
 * The literal ear for pronunciation practice: wav2vec2 running on this device (Transformers.js).
 *
 * Chrome's and Whisper's recognizers are trained to guess what you *meant*, so they quietly fix
 * your pronunciation ("tree o'clock" comes out "three o'clock"). wav2vec2 has no language model:
 * it spells out what it hears, letter by letter, so "tree" stays "tree". Free, no account, and
 * the audio never leaves the device. The model (~90 MB) downloads once and stays in the
 * browser's cache; until it's ready, practice uses the browser's recognizer as before.
 */

import type { Heard } from "./voice";

const MODEL = "Xenova/wav2vec2-base-960h";
const RATE = 16_000;

export type LiteralState =
  | { status: "idle" }
  | { status: "loading"; progress: number }
  | { status: "ready" }
  | { status: "failed" };

type Asr = (audio: Float32Array) => Promise<{ text: string }>;

let state: LiteralState = { status: "idle" };
let asr: Promise<Asr> | null = null;
const listeners = new Set<() => void>();

function set(next: LiteralState) {
  state = next;
  listeners.forEach((l) => l());
}

export const literalState = () => state;
export function onLiteralState(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Starts the one-time download (in the background). Skipped when the phone asks to save data. */
export function preloadLiteral() {
  if (asr) return;
  const conn = (navigator as { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return;
  set({ status: "loading", progress: 0 });
  asr = (async () => {
    const { pipeline } = await import("@huggingface/transformers");
    const files = new Map<string, { loaded: number; total: number }>();
    const pipe = await pipeline("automatic-speech-recognition", MODEL, {
      // q4 (~90 MB): q8 comes out empty in browsers (onnxruntime-web), q4 reads like the full model.
      dtype: "q4",
      progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
        if (p.status !== "progress" || !p.file || !p.total) return;
        files.set(p.file, { loaded: p.loaded ?? 0, total: p.total });
        const all = [...files.values()];
        const progress = all.reduce((a, f) => a + f.loaded, 0) / Math.max(1, all.reduce((a, f) => a + f.total, 0));
        if (state.status === "loading" && Math.round(progress * 100) !== Math.round(state.progress * 100))
          set({ status: "loading", progress });
      },
    });
    return pipe as unknown as Asr;
  })();
  asr.then(
    () => set({ status: "ready" }),
    () => {
      asr = null;
      set({ status: "failed" });
    },
  );
}

/** 16 kHz mono samples from a recording (what wav2vec2 was trained on). */
async function samples(blob: Blob): Promise<Float32Array> {
  const ctx = new AudioContext();
  try {
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    const length = Math.max(1, Math.ceil(decoded.duration * RATE));
    const offline = new OfflineAudioContext(1, length, RATE);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start();
    return (await offline.startRendering()).getChannelData(0);
  } finally {
    void ctx.close();
  }
}

/** What was said, spelled literally ("i tink it is"), or null when nothing was heard. */
export async function transcribeLiteral(blob: Blob): Promise<Heard | null> {
  if (!asr) throw new Error("literal model not loaded");
  const [pipe, audio] = await Promise.all([asr, samples(blob)]);
  const { text } = await pipe(audio);
  const clean = text.toLowerCase().replace(/\s+/g, " ").trim();
  return clean ? { text: clean, language: "en", literal: true } : null;
}
