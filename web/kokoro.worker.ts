/// <reference lib="webworker" />
/**
 * Kokoro text-to-speech inside the visitor's browser, for when the app runs without the local
 * voice server (the deployed version). Same voice as the local server (af_heart), free and with
 * no quota: the model (~90 MB) downloads once from Hugging Face and the browser caches it.
 * Runs in a worker so synthesis never freezes the UI.
 */
import type { KokoroTTS } from "kokoro-js";

type Request = { type: "load"; device?: "wasm" | "webgpu" } | { type: "speak"; id: number; text: string; voice: string; speed: number };

const MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";
/** The onnxruntime-web version @huggingface/transformers 3.8.1 ships with (keep in sync on upgrades). */
const ORT_VERSION = "1.22.0-dev.20250409-89f8206ba4";
let tts: Promise<KokoroTTS> | null = null;

function load(force?: "wasm" | "webgpu") {
  tts ??= (async () => {
    const [{ KokoroTTS }, { env }] = await Promise.all([import("kokoro-js"), import("@huggingface/transformers")]);
    // ONNX Runtime's WASM files (and the helper script its threads need) come from its CDN, pinned
    // to the bundled version. When the page is cross-origin isolated (see vercel.json), WASM runs
    // on several threads, a few times faster than one.
    const onnx = env.backends.onnx as { wasm?: { wasmPaths?: string; numThreads?: number } };
    if (onnx.wasm) {
      onnx.wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
      onnx.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
    }
    // WASM with the 8-bit model by default: ~90 MB, caches reliably, and about realtime on 4
    // threads. WebGPU needs the full-precision model (~310 MB, which browsers often refuse to
    // cache), so it's only used when asked for.
    const webgpu = force === "webgpu";
    let lastPct = -1;
    const model = await KokoroTTS.from_pretrained(MODEL, {
      dtype: webgpu ? "fp32" : "q8",
      device: webgpu ? "webgpu" : "wasm",
      progress_callback: (p: { status: string; progress?: number }) => {
        if (p.status !== "progress" || p.progress === undefined) return;
        const pct = Math.floor(p.progress);
        if (pct !== lastPct) postMessage({ type: "progress", pct: (lastPct = pct) });
      },
    });
    postMessage({ type: "ready", device: webgpu ? "webgpu" : "wasm" });
    return model;
  })();
  tts.catch((err) => {
    tts = null;
    postMessage({ type: "failed", error: String(err) });
  });
  return tts;
}

self.onmessage = async (event: MessageEvent<Request>) => {
  const msg = event.data;
  if (msg.type === "load") {
    void load(msg.device).catch(() => {});
    return;
  }
  try {
    const model = await load();
    const audio = await model.generate(msg.text, { voice: msg.voice as "af_heart", speed: msg.speed });
    const wav = audio.toWav();
    postMessage({ type: "audio", id: msg.id, wav }, [wav]);
  } catch (err) {
    postMessage({ type: "error", id: msg.id, error: String(err) });
  }
};
