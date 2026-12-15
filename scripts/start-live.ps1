# Flamingo for everyone, served from this PC (see docs/SELF-HOSTING.md).
#
#   1. builds the web app (dist/) and the eve server (.output/)
#   2. voice server      http://localhost:8000   (Kokoro on the GPU, Whisper)
#      eve server        http://127.0.0.1:3000   (the tutor: sessions, Gemini, progress)
#   3. app server        http://localhost:8080   (the app + /eve forwarded to eve)
#
# Learner progress lives in .data/live (back it up now and then). To make it public, run
# `tailscale funnel --bg 8080` once (Tailscale Funnel, free): it keeps working after restarts.
#
# -Shared: the PC becomes the second server next to the Hugging Face Space (docs/HOSTING.md):
# progress in Supabase (SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local), and Ollama on this
# PC as the last backup brain.
param([switch]$Shared)
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root

function Test-Port($port) {
  [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}

Write-Host "Building Flamingo..."
npm run build
if (-not $?) { throw "The web build failed." }
npx eve build
if (-not $?) { throw "The eve build failed." }

$data = Join-Path $root ".data\live"
New-Item -ItemType Directory -Force $data | Out-Null

# The voice server (Kokoro on the GPU, plus Whisper): phones get Flamingo's voice made here in
# ~0.3 s instead of ~13 s of CPU per reply. Without it, eve makes the voice on the CPU itself.
if (-not (Test-Port 8000)) {
  Start-Process powershell -ArgumentList "-NoExit", "-ExecutionPolicy", "Bypass", "-File", "`"$root\scripts\start-voice.ps1`""
}

if (-not (Test-Port 3000)) {
  Start-Process powershell -ArgumentList "-NoExit", "-Command", @"
`$host.UI.RawUI.WindowTitle = 'Flamingo - eve (3000)'
Set-Location '$root'
`$env:FLAMINGO_DATA_DIR = '$data'
`$env:NODE_ENV = 'production'
$(if ($Shared) { "`$env:FLAMINGO_STORAGE = 'supabase'; `$env:OLLAMA_BASE_URL = 'http://localhost:11434/v1'" })
npx eve start --port 3000 --host 127.0.0.1
"@
}
if (-not (Test-Port 8080)) {
  Start-Process powershell -ArgumentList "-NoExit", "-Command", @"
`$host.UI.RawUI.WindowTitle = 'Flamingo - app (8080)'
Set-Location '$root'
node scripts/serve.mjs
"@
}

Write-Host "Waiting for eve..."
for ($i = 0; $i -lt 60; $i++) {
  try { if ((Invoke-RestMethod http://localhost:8080/eve/v1/health -TimeoutSec 2).ok) { break } } catch {}
  Start-Sleep 1
}
Write-Host "Flamingo is up: http://localhost:8080"
if (Get-Command tailscale -ErrorAction SilentlyContinue) {
  tailscale funnel status
} else {
  Write-Host "Not public yet: install Tailscale and run 'tailscale funnel --bg 8080' (docs/SELF-HOSTING.md)."
}
