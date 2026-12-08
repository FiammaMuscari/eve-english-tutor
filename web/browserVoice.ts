/**
 * Talks to the Kokoro worker (kokoro.worker.ts). The app warms it up when the server has no voice
 * (the deployed version), keeps using the browser's own voice until the model is downloaded, and
 * switches to Kokoro as soon as it's ready.
 */
const VOICE = "af_heart"; // the same voice as the local voice server (KOKORO_VOICE)

let worker: Worker | null = null;
let state: "idle" | "loading" | "ready" | "failed" = "idle";
let nextId = 0;
const waiting = new Map<number, { resolve: (wav: ArrayBuffer) => void; reject: (err: Error) => void }>();
const listeners = new Set<(s: typeof state, pct?: number) => void>();

function emit(pct?: number) {
  for (const l of listeners) l(state, pct);
}

/** Starts downloading the model in the background (no-op if already started or unsupported). */
export function warmUpBrowserVoice() {
  if (worker || typeof Worker === "undefined") return;
  // Respect data-saver mode: 90 MB is a lot on a metered connection.
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  // Kokoro keeps up with speech only on several threads, which need a cross-origin isolated page
  // (vercel.json) and a few cores. On a single thread or a small phone it would lag behind, so
  // those keep the browser's own voice.
  if (!self.crossOriginIsolated || (navigator.hardwareConcurrency || 1) < 4) return;
  worker = new Worker(new URL("./kokoro.worker.ts", import.meta.url), { type: "module" });
  state = "loading";
  emit(0);
  worker.onmessage = (event) => {
    const msg = event.data;
    if (msg.type === "progress") emit(msg.pct);
    else if (msg.type === "ready") {
      state = "ready";
      emit(100);
    } else if (msg.type === "failed") {
      state = "failed";
      console.warn("Kokoro in the browser couldn't load; keeping the browser voice.", msg.error);
      emit();
    } else if (msg.type === "audio" || msg.type === "error") {
      const p = waiting.get(msg.id);
      waiting.delete(msg.id);
      if (msg.type === "audio") p?.resolve(msg.wav);
      else p?.reject(new Error(msg.error));
    }
  };
  worker.onerror = (e) => {
    state = "failed";
    console.warn("Kokoro worker error; keeping the browser voice.", e.message);
    for (const p of waiting.values()) p.reject(new Error("Kokoro worker failed"));
    waiting.clear();
    emit();
  };
  worker.postMessage({ type: "load" });
}

export const browserVoiceReady = () => state === "ready";

/** Subscribe to loading progress (for a small "preparing the voice" hint). */
export function onBrowserVoice(fn: (s: typeof state, pct?: number) => void) {
  listeners.add(fn);
  fn(state);
  return () => void listeners.delete(fn);
}

/** Synthesizes one chunk of text to a WAV blob. */
export function synthesize(text: string, speed = 1): Promise<Blob> {
  if (!worker || state !== "ready") return Promise.reject(new Error("Kokoro isn't ready"));
  const id = ++nextId;
  return new Promise<ArrayBuffer>((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker!.postMessage({ type: "speak", id, text, voice: VOICE, speed });
  }).then((wav) => new Blob([wav], { type: "audio/wav" }));
}

/** Splits a reply into sentences, so the first one can play while the next is synthesized. */
export function sentences(text: string) {
  const parts = text.match(/[^.!?…]+[.!?…]+["”')\]]*|[^.!?…]+$/g) ?? [text];
  const out: string[] = [];
  for (const raw of parts) {
    const s = raw.trim();
    if (!s) continue;
    // Glue very short bits ("Nice!") to the next sentence: fewer gaps between clips.
    if (out.length && out[out.length - 1]!.length < 12) out[out.length - 1] += ` ${s}`;
    else out.push(s);
  }
  return out;
}
