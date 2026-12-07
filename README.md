# Coach — a free, voice-first English tutor built with eve

Talk to Coach out loud, like chatting with a friend. It answers, gently corrects your
mistakes without breaking the flow, remembers what you struggle with across sessions,
and plans what to practice next. Say something in Spanish when you get stuck and it
teaches you how to say it in English.

Built for the [eve Builder Challenge](https://eve.dev/challenge).

> 🚧 Work in progress. See [docs/PLAN.md](docs/PLAN.md) for the plan and roadmap.

## Why eve

| eve feature | What Coach uses it for |
|---|---|
| Instructions | The tutor persona and correction method |
| Memory | Your level, goals and recurring mistakes, across sessions |
| Tools | Logging mistakes, vocabulary and progress as structured data |
| Subagents | `corrector` (analyzes each sentence) and `planner` (weekly study plan) |
| Skills | Practice modes: small talk, job interview, travel, pronunciation |
| Schedules | Daily mini-challenge and a weekly plan, generated automatically |
| Channels | Voice web UI with a live transcript and a progress dashboard |

## 100% free stack

| | Local | Deployed |
|---|---|---|
| Brain | Ollama (`qwen3:8b`) | Gemini free tier |
| Speech → text | Whisper (local GPU) | Browser Web Speech API |
| Text → speech | Kokoro (local) | Browser Web Speech API |

## Getting started

Requires Node.js 24+ and [Ollama](https://ollama.com).

```bash
ollama pull qwen3:8b
cp .env.example .env.local
npm install
npm run dev
```

## Deploy

```bash
npx eve deploy
```

See the [eve deployment docs](https://eve.dev/docs/guides/deployment/vercel).
