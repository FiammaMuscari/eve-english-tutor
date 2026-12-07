"""
Coach's local voice server: free, offline, runs on CPU so the GPU stays free for the LLM.

- Speech -> text: faster-whisper (OpenAI-compatible /v1/audio/transcriptions and /translations)
- Text -> speech: Kokoro via kokoro-onnx (OpenAI-compatible /v1/audio/speech, returns WAV)

Run: scripts/start-voice.ps1   (downloads the Kokoro model files on first run)
"""

import io
import os
import tempfile
import time
import urllib.request
from pathlib import Path

import soundfile as sf
from fastapi import FastAPI, File, Form, UploadFile
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel

HERE = Path(__file__).parent
MODELS = HERE / "models"
KOKORO_ONNX = MODELS / "kokoro-v1.0.onnx"
KOKORO_VOICES = MODELS / "voices-v1.0.bin"
KOKORO_BASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"

# large-v3-turbo: near large-v3 accuracy (much better with accents than "small"), ~8x faster than large.
WHISPER_SIZE = os.environ.get("WHISPER_SIZE", "large-v3-turbo")
# "auto": an NVIDIA GPU if CUDA works (10x faster), otherwise the CPU.
WHISPER_DEVICE = os.environ.get("WHISPER_DEVICE", "auto")
DEFAULT_VOICE = os.environ.get("KOKORO_VOICE", "af_heart")


def ensure_kokoro_files():
    MODELS.mkdir(exist_ok=True)
    for f in (KOKORO_ONNX, KOKORO_VOICES):
        if not f.exists():
            print(f"Downloading {f.name} (first run only)...", flush=True)
            urllib.request.urlretrieve(KOKORO_BASE + f.name, f)


print("Loading models...", flush=True)
t0 = time.time()
ensure_kokoro_files()

from faster_whisper import WhisperModel  # noqa: E402
from kokoro_onnx import Kokoro  # noqa: E402

def add_cuda_dlls():
    """On Windows, pip's nvidia-cublas-cu12 / nvidia-cudnn-cu12 ship DLLs that aren't on PATH."""
    try:
        import nvidia  # noqa: F401  (namespace package from the pip CUDA wheels)
    except ImportError:
        return
    for root in nvidia.__path__:
        for bin_dir in Path(root).glob("*/bin"):
            os.add_dll_directory(str(bin_dir))
            os.environ["PATH"] = str(bin_dir) + os.pathsep + os.environ["PATH"]


def load_whisper():
    if WHISPER_DEVICE in ("auto", "cuda"):
        try:
            add_cuda_dlls()
            # int8 weights + float16 math: ~1.5 GB of VRAM, leaves room for Ollama on 8 GB cards.
            model = WhisperModel(WHISPER_SIZE, device="cuda", compute_type="int8_float16")
            # Warm up once so a missing CUDA library fails here, not on the first request.
            import numpy as np
            list(model.transcribe(np.zeros(16000, dtype=np.float32), language="en")[0])
            print("Whisper on GPU (CUDA)", flush=True)
            return model
        except Exception as err:  # noqa: BLE001
            print(f"GPU not available for Whisper ({err}); using CPU", flush=True)
    return WhisperModel(
        WHISPER_SIZE, device="cpu", compute_type="int8", cpu_threads=max(4, (os.cpu_count() or 8) // 2)
    )


whisper = load_whisper()
kokoro = Kokoro(str(KOKORO_ONNX), str(KOKORO_VOICES))
print(f"Models ready in {time.time() - t0:.1f}s", flush=True)

app = FastAPI(title="Coach voice server")


@app.get("/health")
def health():
    return {"ok": True, "whisper": WHISPER_SIZE, "voice": DEFAULT_VOICE}


# Context for the decoder: tells Whisper who is speaking, which improves accented, slow speech.
EN_PROMPT = (
    "Hi! I'm practicing my English. I'm from Buenos Aires, Argentina, and I speak slowly, "
    "sometimes with pauses. Well, I think that, um, yesterday I went to work."
)
ES_PROMPT = "Hola, ¿cómo se dice esto en inglés? Soy de Buenos Aires."
# Spanish must be clearly detected; with an accent, English is often misdetected as other languages.
SPANISH_MIN_PROB = float(os.environ.get("WHISPER_SPANISH_MIN_PROB", "0.6"))


def decode(data: bytes):
    from faster_whisper.audio import decode_audio

    with tempfile.NamedTemporaryFile(suffix=".webm", delete=False) as tmp:
        tmp.write(data)
        path = tmp.name
    try:
        return decode_audio(path, sampling_rate=16000)
    finally:
        os.unlink(path)


# Words below this confidence are reported as "unclear": usually a pronunciation problem.
UNCLEAR_BELOW = float(os.environ.get("WHISPER_UNCLEAR_BELOW", "0.55"))
# Greedy decoding (beam 1) is ~2x faster on CPU and barely changes short, clear utterances.
WHISPER_BEAM = int(os.environ.get("WHISPER_BEAM", "1"))


def run_whisper(audio, language: str, task: str = "transcribe", words: list | None = None):
    segments, _ = whisper.transcribe(
        audio,
        language=language,
        task=task,
        beam_size=WHISPER_BEAM,
        initial_prompt=EN_PROMPT if language == "en" else ES_PROMPT,
        condition_on_previous_text=False,
        word_timestamps=words is not None,
        # Slow speakers pause a lot: keep pauses inside one utterance instead of cutting words.
        vad_filter=True,
        vad_parameters={"min_silence_duration_ms": 1500, "speech_pad_ms": 400},
    )
    parts = []
    for s in segments:
        parts.append(s.text.strip())
        if words is not None:
            for w in s.words or []:
                words.append({"word": w.word.strip(), "probability": round(float(w.probability), 2)})
    return " ".join(parts).strip()


def detect_spanish(audio) -> tuple[bool, str, float]:
    language, prob, all_probs = whisper.detect_language(audio)
    es = dict(all_probs).get("es", 0.0) if all_probs else (prob if language == "es" else 0.0)
    return es >= SPANISH_MIN_PROB, language, float(es)


@app.post("/v1/audio/transcriptions")
async def transcriptions(
    file: UploadFile = File(...),
    model: str = Form("whisper"),
    response_format: str = Form("json"),
    language: str = Form("auto"),
):
    t0 = time.time()
    audio = decode(await file.read())
    # The app passes language=en when it already knows (e.g. pronunciation practice): skip detection.
    if language == "en":
        is_spanish, detected, es_prob = False, "en", 0.0
    else:
        is_spanish, detected, es_prob = detect_spanish(audio)
    language = "es" if is_spanish else "en"
    words: list = []
    text = run_whisper(audio, language, words=words if language == "en" else None)
    translation = run_whisper(audio, "es", task="translate") if is_spanish else None
    unclear = [
        w for w in words
        if w["probability"] < UNCLEAR_BELOW and len(w["word"].strip(".,!?'\"")) > 1
    ]
    print(f"[stt] {len(audio) / 16000:.1f}s audio -> {language} (detected {detected}, es={es_prob:.2f}) in {time.time() - t0:.1f}s: {text!r} unclear={unclear}", flush=True)
    if response_format == "verbose_json":
        return {"text": text, "language": language, "translation": translation, "words": words, "unclear": unclear}
    return {"text": text}


@app.post("/v1/audio/translations")
async def translations(file: UploadFile = File(...), model: str = Form("whisper")):
    return {"text": run_whisper(decode(await file.read()), "es", task="translate")}


class SpeechRequest(BaseModel):
    input: str
    model: str = "kokoro"
    voice: str = DEFAULT_VOICE
    speed: float = 1.0
    response_format: str = "wav"


@app.post("/v1/audio/speech")
def speech(req: SpeechRequest):
    if not req.input.strip():
        return JSONResponse({"error": "empty input"}, status_code=400)
    samples, sample_rate = kokoro.create(req.input, voice=req.voice, speed=req.speed, lang="en-us")
    buf = io.BytesIO()
    sf.write(buf, samples, sample_rate, format="WAV")
    return Response(buf.getvalue(), media_type="audio/wav")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=int(os.environ.get("VOICE_PORT", "8000")))
