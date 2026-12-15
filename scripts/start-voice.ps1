# Starts Flamingo's local voice server (Whisper + Kokoro) on http://localhost:8000.
# First time: creates the Python environment and downloads the models (~800 MB).
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$venv = Join-Path $root "voice-server\.venv"
$py = Join-Path $venv "Scripts\python.exe"

if (-not (Test-Path $py)) {
  Write-Host "Creating Python environment (first run)..."
  python -m venv $venv
  & $py -m pip install --upgrade pip
  & $py -m pip install -r (Join-Path $root "voice-server\requirements.txt")
  # NVIDIA GPU? Whisper runs ~10x faster on it: add the CUDA libraries (~1 GB).
  if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
    & $py -m pip uninstall -y onnxruntime  # the CPU build would shadow the GPU one
    & $py -m pip install -r (Join-Path $root "voice-server\requirements-gpu.txt")
  }
}

# Kokoro on the NVIDIA GPU when there is one (CUDA, not TensorRT: no extra install needed).
if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) { $env:ONNX_PROVIDER = "CUDAExecutionProvider" }

& $py (Join-Path $root "voice-server\server.py")
