# Flamingo — a free, voice-first English tutor built with eve

Talk to Flamingo out loud, like chatting with a friend. It opens every conversation with
something new, keeps the chat moving, gently corrects you, colors every word you say by how
clearly you pronounced it, and teaches the English people really speak today (connected
speech, current slang, idioms). Get stuck and say it in Spanish: it shows you how a native
speaker would say it.

No time limits, no ads, no subscription. Everything can run **locally and for free**: the
brain, the ears and the voice.

Built for the [eve Builder Challenge](https://eve.dev/challenge).

## How eve powers Flamingo

| eve feature | What Flamingo uses it for | Where |
|---|---|---|
| Instructions | Tutor persona, correction method, key sounds for Spanish speakers, Spanish→English traps, "you lead the conversation" | `agent/instructions.md` |
| Dynamic instructions | Every turn: live progress (level, weak spots, hard words, today's challenge, plan), a random opening angle and a random "move" (new topic, slang phrase to repeat, mini story…) so no two sessions feel the same | `agent/instructions/learner-progress.ts` |
| Hooks | After every turn: records clarity and unclear words, analyzes mistakes, vocabulary and facts about you; remembers openings so they never repeat | `agent/hooks/track-progress.ts` |
| Memory | Long-term notes about the learner (local disk / Vercel Blob) | `agent/memory/learner.ts` |
| Tools | Session summaries, challenges, weekly plans, progress | `agent/tools/` |
| Subagents | `planner` (weekly plan + daily challenge), `pronunciation` (drills built on your hard words), `corrector` (session review) | `agent/subagents/` |
| Skills | Practice scenes: pronunciation, small talk, work, job interview, travel, restaurant, shopping, health, making friends. The picked topic's scene also goes straight into the live notes, so the opening needs no extra model call | `agent/skills/`, `agent/lib/scenes.ts` |
| Schedules | Daily challenge at 8:00, new weekly plan on Sundays at 20:00 | `agent/schedules/` |
| Channels | Custom `flamingo` channel: dashboard API, phrases, pronunciation tips, translation, speech scores and the voice proxy | `agent/channels/flamingo.ts` |
| React client | The web app talks to the agent through `useEveAgent` (`eve/react`), served by `eveVite()` | `web/`, `vite.config.ts` |

## What you get

- **Talk**: tap Flamingo and it greets you first. Your words appear live in gray while you
  speak, then turn green / amber / red by how clearly Whisper heard each one, with a clarity
  score. Tap any word for a how-to-say-it tip in Spanish and to hear it.
- **Pronunciar**: Flamingo serves short, modern phrases at your level (aimed at the sounds
  you miss), you say them, every word is scored against the phrase, and you get quick
  feedback before the next one.
- **Topics**: free chat, small talk, work, travel, food, or pronunciation practice.
- **▸ Translation**: a small arrow under any line expands it in neutral Spanish.
- **Progress**: level and XP, streak, words to say again, this week's plan, today's
  challenge, mistakes and new words.

## 100% free stack

| | Local | Deployed |
|---|---|---|
| Brain | Gemini free tier (`gemini-3.5-flash-lite`, falls back to other free Gemini models when busy), or Ollama `qwen3:8b` on your GPU | Gemini free tier |
| Speech → text | Whisper `large-v3-turbo` (GPU if available, else CPU) + Chrome/Edge live preview | Browser Web Speech API |
| Text → speech | Kokoro (`kokoro-onnx`) on the voice server | The same Kokoro voice, generated inside the app's Vercel function (`kokoro-js`, full-precision model, one sentence at a time); the device voice only if it doesn't answer in time |
| App | Installable PWA (works offline for the app shell) | Same |

`FLAMINGO_MODEL_PROVIDER` picks the brain (`gemini`, `ollama` or `gateway`); see [.env.example](.env.example).
The Vercel AI Gateway (eve's built-in path) also works, but Vercel only unlocks its free credit
once the account has a credit card on file. eve's default `web_search` tool is turned off: Google's
search grounding isn't part of the Gemini free tier, and a tutor doesn't need the web.

## Run it (Windows)

Requirements: Node.js 24+, Python 3.11+, [Ollama](https://ollama.com), an NVIDIA GPU with
8 GB is best (or use Gemini instead of Ollama).

```powershell
ollama pull qwen3:8b
npm install
copy .env.example .env.local
powershell -ExecutionPolicy Bypass -File scripts\start.ps1
```

`start.ps1` opens Ollama and the voice server in their own windows, then the app at
http://localhost:5173. Use Chrome or Edge and allow the microphone. Press the mic (or hold
<kbd>Space</kbd>) to talk. The first start downloads the voice models (~800 MB, plus ~1 GB of
CUDA libraries on NVIDIA machines).

## Tests and CI/CD

```powershell
npm test            # unit and regression tests (Vitest, no model needed, < 1 s)
npm run check       # typecheck + tests + production build
npm run eval        # eve evals: real conversations against the model (needs a running brain)
```

- **Unit tests** (`tests/`) pin the deterministic logic: hidden-note parsing, practice scoring and
  the 70% pass rule, echo detection, the ¿/¡ fixer, streaks, levels, pronunciation stats, phrase
  picking, sound tips, model selection and the free-tier fallback chain.
- **Evals** (`evals/`) replay what each start-screen topic does and check Flamingo's replies
  (English only, leads with a question, on topic, never echoes the app's notes).
- **CI** ([.github/workflows/ci.yml](.github/workflows/ci.yml)): every push and pull request runs the
  typecheck, the tests and both builds. Pushes to `main`, a nightly run and manual runs also run
  the evals against Gemini; add the `GOOGLE_GENERATIVE_AI_API_KEY` repository secret for that job.
- **CD**: connect the GitHub repository to the Vercel project (Vercel → Project → Settings → Git).
  Every pull request then gets a preview deployment and `main` deploys to production. Add
  `GOOGLE_GENERATIVE_AI_API_KEY` to the Vercel project's environment variables.

## Project layout

```
agent/         the eve agent (instructions, tools, hooks, memory, subagents, skills, schedules, channels)
web/           React app: Talk (voice chat + pronunciation practice) and Progress
voice-server/  local Whisper + Kokoro server (OpenAI-compatible audio API)
scripts/       start scripts
docs/          plan and roadmap
tests/         unit and regression tests (Vitest)
evals/         eve evals (real conversations)
public/        PWA manifest, service worker and icons
```
