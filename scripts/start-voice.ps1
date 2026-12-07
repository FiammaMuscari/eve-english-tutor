# Starts Coach's local voice server (Whisper + Kokoro) on http://localhost:8000.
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
}

& $py (Join-Path $root "voice-server\server.py")
