// Downloads Kokoro (~310 MB) into .data/hf-cache, where agent/lib/tts.ts looks for it, so a new
// server (the Hugging Face Space image) has the voice ready before the first learner talks.
const [{ KokoroTTS }, { env }] = await Promise.all([import("kokoro-js"), import("@huggingface/transformers")]);
env.cacheDir = ".data/hf-cache";
const tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "fp32", device: "cpu" });
const audio = await tts.generate("Ready.", { voice: "af_heart" });
console.log(`Kokoro ready (${audio.audio.length} samples)`);
