# Starts Ollama tuned for Flamingo on an 8 GB GPU (RTX 3070 laptop).
# - 16K context (must match modelContextWindowTokens in agent/lib/model.ts)
# - flash attention + q8_0 KV cache so the context fits next to qwen3:8b
$ErrorActionPreference = "Stop"

Get-Process "ollama*" -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 500

$env:OLLAMA_CONTEXT_LENGTH = "16384"
$env:OLLAMA_FLASH_ATTENTION = "1"
$env:OLLAMA_KV_CACHE_TYPE = "q8_0"
$env:OLLAMA_KEEP_ALIVE = "30m"

$ollama = (Get-Command ollama -ErrorAction SilentlyContinue).Source
if (-not $ollama) { $ollama = "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe" }

Write-Host "Starting Ollama on http://localhost:11434 ..."
& $ollama serve
