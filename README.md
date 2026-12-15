<p align="center">
  <img src="public/icon-512.png" alt="Flamingo, the pink flamingo with yellow headphones" width="120" />
</p>

<h1 align="center">Flamingo</h1>

<p align="center">
  <b>A free, voice-first English tutor for Spanish speakers, built with <a href="https://eve.dev">eve</a>.</b><br/>
  <b>An installable web app (PWA): no app store, no download.</b><br/>
  Talk out loud, get gently corrected, see how clearly you said every word, and watch your real English level grow.
</p>

<p align="center">
  <a href="https://eve-english-tutor.vercel.app"><b>▶ Try it</b></a> ·
  <a href="#-100-free-no-card-no-subscription-no-time-limit">100% free</a> ·
  <a href="#-its-a-pwa-install-it-from-the-browser">Install it (PWA)</a> ·
  <a href="#how-eve-powers-flamingo">How eve powers it</a> ·
  <a href="docs/RESEARCH.md">The research behind it</a> ·
  <a href="#browsers-and-devices">Browsers and devices</a> ·
  <a href="#run-it-locally">Run it</a> ·
  <a href="#tests-and-cicd">Tests and CI/CD</a>
</p>

<p align="center">
  <a href="https://github.com/FiammaMuscari/eve-english-tutor/actions/workflows/ci.yml"><img src="https://github.com/FiammaMuscari/eve-english-tutor/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
</p>

---

<p align="center">
  <img src="docs/images/start.png" alt="Start screen: Flamingo and four ways in" width="23%" />
  <img src="docs/images/practice.png" alt="Pronunciation practice: every word scored, and the sound to fix" width="23%" />
  <img src="docs/images/chat-popup.png" alt="A chat about your own job, with a gentle correction" width="23%" />
  <img src="docs/images/progress.png" alt="Your measured English level and progress" width="23%" />
</p>

Talk to Flamingo like you'd chat with a friend. It speaks first, keeps the chat moving, corrects
you kindly, colors every word you say by how clearly it came out, and teaches the English people
really speak today: connected speech, current slang, idioms. It gets to know you, so a cook
practices kitchen English and a developer practices stand-ups. Stuck? Say it in Spanish and
Flamingo shows you how a native speaker would say it.

Built for the [eve Builder Challenge](https://eve.dev/challenge).

## 💸 100% free: no card, no subscription, no time limit

> **Every part of Flamingo runs on a free tier, or fully on your own computer.**
> The brain, the ears, the voice, the storage and the hosting cost nothing, for you and for whoever
> deploys their own copy.

| | Deployed (the link) | On your computer |
|---|---|---|
| 🧠 **Brain** | Gemini free tier (`gemini-3.5-flash-lite`; when a model is busy it moves to the next free Gemini model and skips busy ones for a minute) | Gemini, or Ollama `qwen3:8b` on your GPU |
| 👂 **Speech → text** | The browser's speech recognition (Chrome, Edge, Safari). In pronunciation practice on phones, the model itself listens to the short recording: it hears a learner's accent far better | Whisper `large-v3-turbo`, which also scores each word |
| 🗣️ **Text → speech** | Kokoro, a studio-like voice. Fixed lines (every practice phrase) are **recorded ahead of time** and play at once; replies are generated on the server (`kokoro-js`) and streamed sentence by sentence. The device voice is only a fallback. For learners of Spanish, the same model speaks Spanish ([how](agent/lib/spanish-sounds.ts)) | Kokoro on the local voice server |
| 💾 **Progress** | JSON files on the host, one per visitor (a private Vercel Blob store when deployed on Vercel) | JSON files in `.data/` |
| 📱 **App** | Installable PWA, opens offline | Same |
| 🚀 **Hosting and CI** | eve self-hosted on the author's PC, public through Tailscale Funnel ([why and how](docs/SELF-HOSTING.md)); GitHub Actions runs the tests | `npm run dev` |

`FLAMINGO_MODEL_PROVIDER` picks the brain (`gemini`, `ollama` or `gateway`); see
[`.env.example`](.env.example). eve's default `web_search` tool is off: Google's search grounding
isn't part of the Gemini free tier, and a tutor doesn't need the web.

## 📱 It's a PWA: install it from the browser

Flamingo is a **Progressive Web App**: a website that installs like an app. There is nothing to
download from a store and nothing to update by hand.

| Where | How to install |
|---|---|
| **Android** (Chrome) | Tap **📲 Instalar app** on the start screen, or the browser menu → *Install app* |
| **iPhone / iPad** (Safari) | Share button → *Add to Home Screen* |
| **Computer** (Chrome, Edge) | The install icon at the right of the address bar |

Once installed it has its own icon, opens full screen like any app, starts without a connection,
and keeps the practice phrases you've heard on the device. Every new version arrives by itself
the next time you open it.

## What you get

<img src="docs/images/practice.png" alt="A missed word, and the sound to change" width="230" align="right" />

- **Talk**: tap Flamingo and it greets you first. Your words appear live while you speak, then
  turn green, amber or red by how clearly they were heard. In a chat the mic waits for your tap,
  so you can think; it sends by itself when you stop talking.
- **Pronunciar**: short, modern phrases at your level, aimed at the sounds you miss. Flamingo says
  the phrase, the mic opens by itself, every word is scored, and you get instant feedback before
  the next one.
- **Feedback about the sound, not just the word**: when "ship" comes out as "sheep", Flamingo
  says so and tells you what to change. Ten contrasts Spanish speakers typically miss.
- **It gets to know you**: say you work in a professional kitchen and you get kitchen English;
  say you're a developer and you get stand-ups and pull requests. Your job and interests shape
  the questions, the role-plays, the tips and the slang. No form to fill in: it listens.
- **Spaced review**: the words you mispronounce and the expressions you were taught come back
  after 1, 3, 7, 14 and 30 days, in conversation, until you've got them.
- **Four ways in**: free chat, pronunciation practice, small talk, or work (each one is an eve
  skill). Travel, food, shopping, health and the rest are skills too: Flamingo moves into them
  when the conversation goes there.

<br clear="right" />

<img src="docs/images/progress-memory.png" alt="Progress: level, streak, what Flamingo knows about you, what comes back today" width="230" align="right" />

- **Your real English level** (A1 to C2): measured from what you say, not from how much you
  practice ([how](#how-your-english-level-is-measured)), with a confidence and a breakdown.
- **Progress**: practice level and XP, streak, words to say again, what comes back today,
  mistakes and new words. It refreshes by itself while you talk.
- **Works both ways**: a swap on the start screen turns the app round for English speakers
  learning Spanish: the chats and Pronunciar (40 Spanish phrases, tips in English for the rolled
  rr, ñ, ll and pure vowels), a Spanish voice, and the translation arrow pointing to English.
  Each side keeps its own progress and memory.
- **Yours alone, with no sign-in**: each device gets its own progress. Nobody else sees or
  changes it ([privacy](#privacy)).
- **Optional sign-in with Google**: one tap ties the progress you already have to your account,
  so another phone opens the same progress. The server checks the token with Google and keeps
  a hash of the account, never the email ([`agent/lib/account.ts`](agent/lib/account.ts)).
- **Translation**: a small arrow under any line shows it in neutral Spanish.
- **Sound settings**: five natural voices, speed, volume, and a quick voice test.
- **Made for phones**: sizes follow the screen, panels open as popups and nothing moves under
  your eyes, light and dark mode. Install it on your home screen (Android, iPhone, desktop).

<br clear="right" />

<p align="center">
  <img src="docs/images/chat.png" alt="A chat: Flamingo's line, yours colored by clarity" width="23%" />
  <img src="docs/images/settings.png" alt="Sound, mic and pace settings, as a popup" width="23%" />
  <img src="docs/images/practice-dark.png" alt="Dark mode" width="23%" />
</p>

## How eve powers Flamingo

| eve feature | What Flamingo uses it for | Where |
|---|---|---|
| Instructions | Tutor persona, correction method, key sounds for Spanish speakers, Spanish→English traps, "you lead the conversation" | [`agent/instructions.md`](agent/instructions.md) |
| Dynamic instructions | Before every turn: your measured level (and how to speak at it), weak spots, hard words, today's challenge and plan, a random opening angle and a random "move", plus the chosen topic's scene, so the opening needs no extra model call | [`agent/instructions/learner-progress.ts`](agent/instructions/learner-progress.ts) |
| Hooks | After every turn, without relying on the model to call tools: records clarity and unclear words, analyzes mistakes, new vocabulary and facts about you (your long-term profile, in durable storage), and **measures your English level** | [`agent/hooks/track-progress.ts`](agent/hooks/track-progress.ts) |
| Skills | Practice scenes: pronunciation, small talk, work, job interview, travel, restaurant, shopping, health, making friends | [`agent/skills/`](agent/skills), [`agent/lib/scenes.ts`](agent/lib/scenes.ts) |
| Subagents | `planner` (weekly plan and daily challenge), `pronunciation` (drills built on your hard words), `corrector` (session review) | [`agent/subagents/`](agent/subagents) |
| Tools | Session summaries, challenges, weekly plans, progress | [`agent/tools/`](agent/tools) |
| Sandbox | The free in-process just-bash sandbox instead of a Vercel Sandbox VM (Flamingo runs no commands); eve's default bash/file/web tools are off, so prompts stay small and replies start sooner | [`agent/sandbox.ts`](agent/sandbox.ts), [`agent/agent.ts`](agent/agent.ts) |
| Channel auth | Each device's random id becomes the session's caller (a custom `AuthFn`), so every tool, hook, subagent and instruction of that session reads and writes that visitor's progress only | [`agent/channels/eve.ts`](agent/channels/eve.ts) |
| Channels | A custom `flamingo` channel in the same server: progress API, phrases, tips, translation, speech scores, and the **Kokoro voice streamed sentence by sentence** | [`agent/channels/flamingo.ts`](agent/channels/flamingo.ts) |
| Sessions and streaming | Durable conversations streamed to the app, with retries when the free model is busy | eve runtime |
| React client | The app talks to the agent with `useEveAgent` (`eve/react`), served by `eveVite()` | [`web/`](web), [`vite.config.ts`](vite.config.ts) |
| Evals | Real conversations for every topic, run by hand from CI | [`evals/`](evals) |
| Deploy | `eve build` + `eve start` on the author's PC (self-hosting); `eve deploy` to Vercel still works | [`docs/SELF-HOSTING.md`](docs/SELF-HOSTING.md) |

```mermaid
flowchart LR
  subgraph Phone or browser
    A[React app<br/>useEveAgent] -->|your words| B
    M[Mic: Chrome / Safari<br/>speech recognition] --> A
    A -->|play| V[Kokoro voice]
  end
  subgraph Vercel: one eve server
    B[eve session] --> I[Instructions +<br/>live notes: level, topic, mistakes]
    I --> G[Gemini free tier<br/>busy? next free model]
    B --> H[Hook after each turn:<br/>mistakes, words, level]
    H --> S[(Progress<br/>Vercel Blob)]
    C[flamingo channel] --> S
    C --> K[Kokoro TTS<br/>streamed clips]
  end
  A -->|progress, phrases, voice| C
  K --> V
```

## How your English level is measured

<details>
<summary><b>Five signals from what you say, each mapped to a CEFR band (open for the details)</b></summary>

The level (A1–C2) comes from **what you say in English**: your last 40 sentences, never from how
many turns or XP you have (that's the separate practice level). Spanish sentences and
pronunciation drills don't count. Five signals, each mapped to a CEFR band:

| Signal | What it looks at | Weight |
|---|---|---|
| Sentence length | Words per turn | 25% |
| Vocabulary variety | Moving-average type/token ratio (MATTR) | 20% |
| Connectors | because, although, which, when… per turn | 20% |
| Verb tenses | How many different tenses you use | 10% |
| Accuracy | Mistakes per 100 words (from the analysis hook) | 25% |

Once there are at least three, the model's own per-turn judgments (median) count for half.
There's no estimate before 4 sentences and about 40 words. Confidence is *baja* under 10
sentences, *media* under 25, and *alta* from 25. The dashboard shows each signal and its band.
Code and tests: [`agent/lib/proficiency.ts`](agent/lib/proficiency.ts),
[`tests/proficiency.test.ts`](tests/proficiency.test.ts).

</details>

## The research behind it

The design follows what studies of mobile language learning, speech-recognition feedback,
pronunciation teaching and memory have found. [docs/RESEARCH.md](docs/RESEARCH.md) has the full
map, with 38 checked references and what the evidence does *not* support. In short:

| Finding | In Flamingo |
|---|---|
| Aim for being understood, not for a native accent; errors that change the word matter most (Derwing & Munro, 2005; Munro & Derwing, 2006) | Tips sorted by how much a sound matters: vowels and b/v first, `th` last |
| Speech-recognition feedback works best when explicit and about single sounds (Ngo, Chen & Lai, 2024) | "«ship» sonó como «sheep»: su i es corta" |
| Prompts to self-correct beat hearing the answer again (Lyster & Saito, 2010) | A repeated kind of mistake gets "try that again", not the fix |
| Spaced reviews and retrieval beat cramming and re-reading (Cepeda et al., 2006; Roediger & Karpicke, 2006) | Hard words and taught expressions return on an expanding schedule, and you have to say them |
| Gamification helps a little; leaderboards and badges can backfire (Sailer & Homner, 2020; Hanus & Fox, 2015) | XP and a streak, apart from the measured level; no rankings |
| Time pressure costs accuracy (Yuan & Ellis, 2003) | Calm timers by default, or no clock |

## Browsers and devices

<details>
<summary><b>Chrome, Edge, Safari, Android, iPhone and iPad; Firefox without the mic (open for the table)</b></summary>

Every change is tested in these browsers and screens before it ships (see [Tests](#tests-and-cicd)):

| | Opens and works | Talks with its voice | Hears you |
|---|---|---|---|
| Chrome / Edge (Windows, Mac, Linux) | ✅ | ✅ | ✅ |
| Chrome on Android (Pixel 7) | ✅ | ✅ | ✅ |
| Safari on Mac | ✅ | ✅ | ✅ |
| Safari on iPhone (15, SE) and iPad | ✅ | ✅ | ✅ (iOS 14.5+) |
| Firefox (desktop) | ✅ | ✅ | ❌ Firefox has no speech recognition: the app says so and you can type in the chat |

Phones and tablets are tested with Playwright's device emulation on the real engines (Chromium for
Android, WebKit for iPhone and iPad), with a fake microphone that behaves like each of them.

</details>

## Run it locally

<details>
<summary><b>Node.js, a free Gemini key or Ollama, one command (open for the steps)</b></summary>

Requirements: Node.js 26, Python 3.11+ for the voice server, and either a free
[Gemini API key](https://aistudio.google.com/apikey) or [Ollama](https://ollama.com) with an
8 GB NVIDIA GPU.

```powershell
npm install
copy .env.example .env.local   # add GOOGLE_GENERATIVE_AI_API_KEY, or use Ollama
powershell -ExecutionPolicy Bypass -File scripts\start.ps1
```

`start.ps1` opens Ollama and the voice server (Whisper + Kokoro) in their own windows, then the
app at http://localhost:5173. Allow the microphone, then press the mic (or hold
<kbd>Space</kbd>) to talk. The first start downloads the voice models (~800 MB).

Just the app and the agent, without the local voice server: `npm run dev`. The voice then comes
from Kokoro inside the agent, and your speech from the browser.

</details>

## Deploy

<details>
<summary><b>One command with eve deploy, plus a private Blob store (open for the steps)</b></summary>

```powershell
npx eve deploy --non-interactive --yes
```

On the Vercel project:

1. Add `GOOGLE_GENERATIVE_AI_API_KEY` to its environment variables.
2. Connect a **private Blob store** so progress is durable and shared between server instances
   (without it, progress lives in each instance's `/tmp` and gets lost):
   ```powershell
   npx vercel blob create-store flamingo-progress --access private --region iad1 --yes
   ```
   Then deploy again.

</details>

## Tests and CI/CD

<details>
<summary><b>Unit, browser, live and eval tests; deploys on every push to main (open for the details)</b></summary>

```powershell
npm test                 # unit and regression tests (Vitest, no model needed, < 1 s)
npm run test:browsers    # the app in Chrome, Firefox, Safari, Android, iPhone and iPad (Playwright)
npm run test:live        # the same, plus real-server checks, against the deployed site
npm run check            # typecheck + unit tests + production build
npm run eval             # eve evals: real conversations against the model
```

- **Unit tests** ([`tests/`](tests)): scoring, sound contrasts, spaced review, the level estimator,
  storage per visitor, sign-in, the voice and its recordings.
- **Browser tests** ([`e2e/`](e2e)): every screen in six device profiles, light and dark: nothing
  hidden or overlapping, popups that move nothing, practice with a fake mic. The API is mocked.
- **Live checks** ([`e2e/live.spec.ts`](e2e/live.spec.ts)): the deployed server, its voice and the app.
- **Evals** ([`evals/`](evals)): real conversations with the model, checked every night.

The pipeline ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)):

```mermaid
flowchart LR
  P[push / pull request] --> C[typecheck, unit tests,<br/>web + agent builds]
  P --> B[browser tests<br/>Chrome+Android · Firefox · Safari+iPhone+iPad]
  C --> D{main?}
  B --> D
  D -->|yes| E[eve deploy to Vercel]
  E --> L[live checks in every browser]
  N[every night] --> L
  N --> V[eve evals with the real model]
```

Repository secrets it uses (each step skips with a warning while its secret is missing):

| Secret | For |
|---|---|
| `VERCEL_TOKEN` | Deploying from CI ([create one](https://vercel.com/account/tokens)). Optional variable `VERCEL_TEAM` if the project is in a team. |
| `GOOGLE_GENERATIVE_AI_API_KEY` | The nightly evals |

</details>

## Project layout

<details>
<summary><b>Where things live (open)</b></summary>

```
agent/         the eve agent: instructions, hooks, tools, sandbox, subagents, skills, channels
web/           React app: Talk (voice chat + pronunciation practice), Progress, sound settings
e2e/           browser tests (Playwright) and live checks
tests/         unit and regression tests (Vitest)
evals/         eve evals (real conversations)
voice-server/  local Whisper + Kokoro server (OpenAI-compatible audio API)
public/        PWA manifest, service worker and icons
scripts/       start scripts and the live test runner
docs/          the research behind the design, plan and prompts
```

</details>

## Privacy

- **Every visitor has their own progress.** The app gives each device a random id (no sign-in),
  and the server keeps one progress per id: nobody sees or changes anyone else's.
- **It stays in your own storage**: a private Blob store on your Vercel project, or a file on
  your computer. That includes what Flamingo learns about you (your job and interests).
- **Conversations go to the model provider you choose** (Gemini, or Ollama on your machine). In
  pronunciation practice on a phone, so does the short recording of the phrase; it isn't kept.
- **No analytics, no ads.** For something current to talk about, the server reads Wikipedia's
  public most-read list of the day; nothing about you is sent.
- Signing in with Google is optional: see the app's [privacy page](https://eve-english-tutor.vercel.app/privacy.html).
