# Starts everything Flamingo needs, each in its own window:
#   1. Ollama (the brain)          http://localhost:11434
#   2. Voice server (Whisper+Kokoro) http://localhost:8000
#   3. Web app + eve agent          http://localhost:5173  (opens in your browser)
$root = Split-Path $PSScriptRoot -Parent

function Test-Port($port) {
  [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}

if (-not (Test-Port 11434) -or -not (Get-Process ollama -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "*ollama.exe" })) {
  Start-Process powershell -ArgumentList "-NoExit", "-ExecutionPolicy", "Bypass", "-File", "`"$root\scripts\start-ollama.ps1`""
}
if (-not (Test-Port 8000)) {
  Start-Process powershell -ArgumentList "-NoExit", "-ExecutionPolicy", "Bypass", "-File", "`"$root\scripts\start-voice.ps1`""
}

Write-Host "Waiting for the voice server (first start takes ~1-2 minutes)..."
for ($i = 0; $i -lt 90 -and -not (Test-Port 8000); $i++) { Start-Sleep 2 }

Start-Job { Start-Sleep 8; Start-Process "http://localhost:5173" } | Out-Null
Set-Location $root
npm run dev
