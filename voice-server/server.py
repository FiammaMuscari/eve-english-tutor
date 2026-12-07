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

WHISPER_SIZE = os.environ.get("WHISPER_SIZE", "small")
WHISPER_DEVICE = os.environ.get("WHISPER_DEVICE", "cpu")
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

whisper = WhisperModel(
    WHISPER_SIZE,
    device=WHISPER_DEVICE,
    compute_type="int8" if WHISPER_DEVICE == "cpu" else "float16",
    cpu_threads=max(4, (os.cpu_count() or 8) // 2),
)
kokoro = Kokoro(str(KOKORO_ONNX), str(KOKORO_VOICES))
print(f"Models ready in {time.time() - t0:.1f}s", flush=True)

app = FastAPI(title="Coach voice server")


@app.get("/health")
def health():
    return {"ok": True, "whisper": WHISPER_SIZE, "voice": DEFAULT_VOICE}


def run_whisper(data: bytes, task: str):
    with tempfile.NamedTemporaryFile(suffix=".webm", delete=False) as tmp:
        tmp.write(data)
        path = tmp.name
    try:
        segments, info = whisper.transcribe(
            path,
            task=task,
            beam_size=1,
            vad_filter=True,
            # Bias towards English unless the learner clearly speaks Spanish.
            language=None,
        )
        text = " ".join(s.text.strip() for s in segments).strip()
        return text, info.language
    finally:
        os.unlink(path)


@app.post("/v1/audio/transcriptions")
async def transcriptions(
    file: UploadFile = File(...),
    model: str = Form("whisper"),
    response_format: str = Form("json"),
):
    text, language = run_whisper(await file.read(), "transcribe")
    if response_format == "verbose_json":
        return {"text": text, "language": language}
    return {"text": text}


@app.post("/v1/audio/translations")
async def translations(file: UploadFile = File(...), model: str = Form("whisper")):
    text, _ = run_whisper(await file.read(), "translate")
    return {"text": text}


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
