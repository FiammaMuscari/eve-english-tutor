import { defineChannel, GET, POST } from "eve/channels";
import { spanishMarks } from "../lib/spanish";
import {
  cleanVocab,
  deviceAuth,
  GUEST,
  LEARNER_HEADER,
  learnerKey,
  learnerOf,
  learningOf,
  markPracticed,
  progressSummary,
  readData,
  recordSessionEnd,
  recordSpeech,
  today,
  updateData,
} from "../lib/store";
import { clampSpeed, isVoiceId, loadKokoro, SPANISH_VOICE, synthesizeWav } from "../lib/tts";
import { audioType, wavToMp3 } from "../lib/mp3";
import { cachedClip, clipKey, saveClip } from "../lib/voice-cache";
import { fairQueue } from "../lib/voice-queue";

/**
 * Flamingo's own HTTP routes, used by the web app:
 * - dashboard data and "regenerate plan/challenge" buttons
 * - proxies to the local voice services (Whisper STT and Kokoro TTS), so the browser
 *   only talks to one origin. Both speak the OpenAI audio API (e.g. speaches, Kokoro-FastAPI).
 * - without the voice server (the deployed app), Kokoro runs inside this server (lib/tts.ts).
 */

// Both default to the bundled voice-server/ (scripts/start-voice.ps1), which serves STT and TTS.
const whisperUrl = () => process.env.WHISPER_URL ?? "http://localhost:8000";
const kokoroUrl = () => process.env.KOKORO_URL ?? "http://localhost:8000";

async function reachable(url: string, timeoutMs = 800) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return res.status < 500;
  } catch {
    return false;
  }
}

/** The voice and speed from a request, checked (only Kokoro voice ids like "af_heart" pass). */
function voiceOptions(body: { voice?: unknown; speed?: unknown }) {
  return {
    voice: isVoiceId(body.voice) ? body.voice : (process.env.KOKORO_VOICE ?? "af_heart"),
    speed: clampSpeed(body.speed),
  };
}

/** The language Flamingo speaks to this caller: Spanish to those learning it, English otherwise. */
const speaks = (request: Request) => (learningOf(request) === "es" ? ("es" as const) : ("en" as const));

/**
 * The lock: on Vercel, Kokoro never runs (making the voice on its CPU is what paused the account
 * in December 2026). The voice comes from the PC (FLAMINGO_VOICE_FROM: its public address, whose
 * GPU makes a reply in ~0.3 s); when the PC doesn't answer, the app speaks with the device's voice.
 */
const kokoroHere = () => !process.env.VERCEL;
const voiceFrom = () => process.env.FLAMINGO_VOICE_FROM?.trim().replace(/\/+$/, "") || null;

/** Sends a voice request on to the PC and streams its answer back; null when the PC doesn't answer. */
async function fromPc(request: Request, path: string, body?: unknown): Promise<Response | null> {
  const base = voiceFrom();
  if (!base) return null;
  const started = Date.now();
  const wait = new AbortController();
  const timer = setTimeout(() => wait.abort(), 8_000); // until the answer starts: ~1 s warm, 3-5 s after a quiet spell
  request.signal?.addEventListener("abort", () => wait.abort(), { once: true });
  try {
    const res = await fetch(`${base}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json", [LEARNER_HEADER]: request.headers.get(LEARNER_HEADER) ?? "" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: wait.signal,
    });
    clearTimeout(timer);
    if (!res.ok || !res.body) {
      console.warn(`[flamingo] voice PC answered ${res.status} for ${path}`);
      return null;
    }
    // One line per voice request in Vercel's logs: the way to see that the PC is doing the talking.
    console.info(`[flamingo] voice from the PC: ${path.split("/").pop()} in ${Date.now() - started} ms`);
    return new Response(res.body, {
      headers: { "content-type": res.headers.get("content-type") ?? "application/octet-stream", "cache-control": "no-store" },
    });
  } catch (error) {
    clearTimeout(timer);
    const cause = (error as { cause?: unknown })?.cause;
    console.warn(`[flamingo] voice PC unreachable for ${path}: ${String(error)}${cause ? ` (cause: ${String((cause as Error).message ?? cause)})` : ""}`);
    return null;
  }
}

const NO_VOICE = () => new Response("La voz natural no está disponible ahora", { status: 503 });

export type ClipFormat = "wav" | "mp3";
const formatOf = (body: { format?: unknown }): ClipFormat => (body.format === "mp3" ? "mp3" : "wav");

/** Clips being made, in a fair order when several learners talk at once (lib/voice-queue.ts). */
let gpuUp = false;
const voiceLine = fairQueue(() => (gpuUp ? 2 : 1), 40);

/**
 * One clip (WAV, or MP3 for apps that ask: ~10x smaller). Saved on disk once made, so the same
 * line is never made twice. `index` is the sentence's place in its reply: first ones go first.
 */
async function speechClip(
  text: string,
  voice: string,
  speed: number,
  lang: "en" | "es" = "en",
  format: ClipFormat = "wav",
  index = 0,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  const key = clipKey(lang, lang === "es" ? SPANISH_VOICE : voice, speed, format === "mp3" ? `mp3|${text}` : text);
  const saved = await cachedClip(key);
  if (saved) return saved;
  const clip = await voiceLine.add(
    index,
    async () => {
      const wav = await makeClip(text, voice, speed, lang);
      return format === "mp3" ? wavToMp3(wav) : wav;
    },
    signal,
  );
  void saveClip(key, clip);
  return clip;
}

/** Makes a clip: the voice server on this PC when it runs (GPU, fastest), else Kokoro here. */
async function makeClip(text: string, voice: string, speed: number, lang: "en" | "es"): Promise<ArrayBuffer> {
  // Spanish (for learners of Spanish) is always made here: see synthesizeWav.
  if (lang === "en" && (await localVoiceServer())) {
    const res = await fetch(`${kokoroUrl()}/v1/audio/speech`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: process.env.KOKORO_MODEL ?? "kokoro", voice, speed, input: text, response_format: "wav" }),
    }).catch(() => null);
    if (res?.ok) return res.arrayBuffer();
  }
  if (!kokoroHere()) throw new Error("Kokoro never runs on Vercel");
  return synthesizeWav(text, voice, speed, lang);
}

/** Whether the voice server on this PC is up (checked at most every 30 s; never on Vercel). */
let localCheck = { at: 0, up: Promise.resolve(false) };
function localVoiceServer() {
  if (process.env.VERCEL && !process.env.KOKORO_URL) return Promise.resolve(false);
  if (Date.now() - localCheck.at > 30_000) {
    localCheck = { at: Date.now(), up: reachable(`${kokoroUrl()}/health`) };
    void localCheck.up.then((up) => (gpuUp = up));
  }
  return localCheck.up;
}

export default defineChannel({
  routes: [
    GET("/eve/v1/flamingo/progress", async (request) => {
      const data = await readData(learnerOf(request));
      return Response.json({
        ...progressSummary(data),
        mistakes: data.mistakes,
        vocab: cleanVocab(data.vocab, data.mistakes),
        sessions: data.sessions,
        practiceDays: data.practiceDays,
        challenges: data.challenges.slice(-14),
        clarityTrend: data.clarity.slice(-24).map((c) => Math.round(c.score * 100)),
      });
    }),

    // Sign-in with Google (lib/account.ts). Off (an empty id) until GOOGLE_CLIENT_ID is set.
    GET("/eve/v1/flamingo/account", async () => {
      const { googleClientId } = await import("../lib/account");
      return Response.json({ googleClientId: googleClientId() });
    }),

    // Body: { credential } (Google's ID token). Answers with the account's learner id and name.
    POST("/eve/v1/flamingo/sign-in", async (request) => {
      const { googleClientId, learnerOfAccount, rememberName, verifyGoogle } = await import("../lib/account");
      const body = (await request.json().catch(() => ({}))) as { credential?: unknown };
      const user = await verifyGoogle(body.credential, googleClientId());
      if (!user) return Response.json({ error: "No pude comprobar tu cuenta de Google." }, { status: 401 });
      // The account points at the device's base id: the app adds "_es" itself for the Spanish side.
      const learner = await learnerOfAccount(user, learnerOf(request).replace(/_es$/, ""));
      await rememberName(learner, user.name).catch(() => {});
      return Response.json({ learner, name: user.name });
    }),

    // Asks the planner (through Flamingo) for a new weekly plan or today's challenge.
    POST("/eve/v1/flamingo/plan/:kind", async (request, { from, params }) => {
      const who = learnerOf(request);
      // "Otro reto": a new one must not be the same challenge again.
      const current = params.kind === "challenge" ? progressSummary(await readData(who)).todaysChallenge?.title : undefined;
      const prompt =
        params.kind === "challenge"
          ? `Ask the planner subagent to create today's speaking challenge${
              current ? `, on a different subject from the current one ("${current.slice(0, 80)}")` : ""
            }. Then end.`
          : "Ask the planner subagent to review the learner's progress and create a new weekly study plan. Then end.";
      // The planner's session belongs to this visitor: its tools save the plan in their progress.
      const delivery = await from(`dashboard-${params.kind}-${today()}-${Date.now()}`).send(prompt, {
        auth: who === GUEST ? null : deviceAuth(who),
      });
      return Response.json(delivery, { status: 202 });
    }),

    // Neutral Spanish translation of a line, for the ▸ toggle under captions.
    POST("/eve/v1/flamingo/translate", async (request) => {
      const { text } = (await request.json()) as { text: string };
      if (!text?.trim()) return Response.json({ translation: "" });
      const { generateText } = await import("ai");
      const { flamingoModel, quickCall } = await import("../lib/model");
      const source = text.slice(0, 1500);
      try {
        const { text: translation, finishReason } = await generateText({
          model: flamingoModel().model,
          system: learningOf(request) === "es"
            ? // Learning Spanish: the arrow under a line shows it in English.
              "Translate the Spanish text into natural, everyday English. Translate expressions by meaning, never " +
              "word by word. Reply with the translation only, no quotes, no notes.\n/no_think"
            : "Translate the English text into natural, neutral Latin American Spanish: use 'tú', no regional " +
            "slang or expressions (no 'che', no voseo). Use correct Spanish punctuation: open every question " +
            "with ¿ and every exclamation with ¡. Translate expressions and slang by meaning, never word by " +
            "word ('No way!' → '¡No puede ser!', 'Quick question:' → 'Una pregunta rápida:'). " +
            "Reply with the translation only, no quotes, no notes. " +
            "Keep English words that are being taught exactly as they are.\n/no_think",
          prompt: source,
          // a translation is about as long as the original: anything far longer is a runaway loop
          ...quickCall(Math.min(700, 60 + Math.ceil(source.length / 2)), 20_000),
        });
        const clean = translation.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
        if (finishReason === "length" || !clean) return Response.json({ translation: "" }, { status: 502 });
        return Response.json({ translation: learningOf(request) === "es" ? clean : spanishMarks(clean) });
      } catch {
        return Response.json({ translation: "" }, { status: 504 }); // timed out: the app offers a retry
      }
    }),

    // How to say one English word, for a Spanish speaker: sound rules first, the model as a fallback
    // (cached on the learner's hard words).
    POST("/eve/v1/flamingo/tip", async (request) => {
      const { word } = (await request.json()) as { word: string };
      const key = word?.toLowerCase().replace(/[^a-z'-]/g, "");
      if (!key) return Response.json({ tip: "" });
      // Known hard sounds: instant and always right.
      const { soundTips } = await import("../lib/sounds");
      const rules = soundTips(key);
      if (rules.length) return Response.json({ tip: rules.join(" ") });
      const who = learnerOf(request);
      const cached = (await readData(who)).pronunciation.find((p) => p.word === key)?.tip;
      if (cached) return Response.json({ tip: cached });
      const { generateText } = await import("ai");
      const { flamingoModel, quickCall } = await import("../lib/model");
      const { text, finishReason } = await generateText({
        model: flamingoModel().model,
        ...quickCall(120, 20_000),
        system: [
          "Eres un coach de pronunciación de inglés para hispanohablantes. Respondes SIEMPRE en español neutro " +
            "latinoamericano (tú, sin modismos, sin 'che').",
          "Formato exacto, una sola línea: «respelling» · consejo.",
          "El respelling se lee con letras del español; la sílaba fuerte va en MAYÚSCULAS si tiene 2 o más sílabas. " +
            "El consejo es UNA frase corta sobre el sonido más difícil para un hispanohablante. Sin IPA, sin markdown.",
          "Ejemplos:",
          "think → «tink» · Saca la punta de la lengua entre los dientes para la th y sopla suave.",
          "very → «VÉ-ri» · La v no es b: apoya los dientes de arriba sobre el labio de abajo.",
          "comfortable → «CÁMF-ter-bol» · Son solo 3 sílabas: la o del medio casi desaparece.",
          "thought → «tot» · Lengua entre los dientes para la th; la ough suena como una o abierta y larga.",
          "world → «uérld» · Redondea los labios para la w y une la r con la l sin vocal en medio.",
          "/no_think",
        ].join("\n"),
        prompt: `${key} →`,
      });
      if (finishReason === "length") return Response.json({ tip: "" }); // rambled: don't cache it
      const tip = text
        .replace(/<think>[\s\S]*?<\/think>/g, "")
        .replace(/^.*?→\s*/, "")
        .replace(/\s*\n+\s*/g, " ")
        .trim();
      await updateData((data) => {
        const item = data.pronunciation.find((p) => p.word === key);
        if (item) item.tip = tip;
      }, who);
      return Response.json({ tip });
    }),

    // Next phrase for pronunciation practice: random, at the learner's level, aimed at their hard sounds.
    POST("/eve/v1/flamingo/phrase", async (request) => {
      const { recent } = (await request.json().catch(() => ({}))) as { recent?: string[] };
      // Learning Spanish: its own phrase bank.
      if (learningOf(request) === "es") {
        const { pickPhraseEs } = await import("../lib/phrases-es");
        return Response.json(pickPhraseEs({ recent }));
      }
      const { pickPhrase } = await import("../lib/phrases");
      const p = progressSummary(await readData(learnerOf(request)));
      // Words whose spaced review is due come first: the phrase gives a chance to say their sound again.
      const hardWords = [...new Set([...p.review.words, ...p.hardWords.map((w) => w.word)])];
      return Response.json(pickPhrase({ cefr: p.cefr, hardWords, recent }));
    }),

    // The learner left a session (Nueva, another topic, or closed the app: sent as a beacon).
    // Body: { id, topic, turns, startedAt }. It counts once, and not on top of Flamingo's recap.
    POST("/eve/v1/flamingo/session-end", async (request) => {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const end = {
        id: String(body.id ?? "").slice(0, 64),
        topic: String(body.topic ?? "").slice(0, 40),
        turns: Number(body.turns) || 0,
        startedAt: String(body.startedAt ?? ""),
      };
      if (!end.startedAt || Number.isNaN(Date.parse(end.startedAt))) return Response.json({ saved: false }, { status: 400 });
      // A closing page sends this as a beacon, which can't carry headers: the id comes in the body.
      const who = learnerOf(request) === GUEST ? learnerKey(String(body.learner ?? "")) : learnerOf(request);
      const saved = await updateData((data) => recordSessionEnd(data, end), who);
      return Response.json({ saved });
    }),

    // Pronunciation scores that arrive after the message was already sent (Whisper runs in the
    // background while the conversation goes on). Body: { clarity, unclear: string[], said: string[] }
    // (`said`: the words heard clearly, which move the spaced review of the learner's hard words).
    POST("/eve/v1/flamingo/speech-score", async (request) => {
      const { clarity, unclear, said, chat } = (await request.json()) as {
        clarity?: number;
        unclear?: string[];
        said?: string[];
        chat?: boolean;
      };
      const clean = (list?: string[]) =>
        (Array.isArray(list) ? list : [])
          .slice(0, 80)
          .map((w) => String(w).toLowerCase().replace(/[^a-z'-]/g, ""))
          .filter((w) => w.length > 1);
      const words = clean(unclear);
      await updateData((data) => {
        // Pronunciation attempts never reach the agent, but they count: a practice day and XP.
        markPracticed(data);
        // A chat message's late scores: the hook already counted that turn.
        if (!chat) data.turns += 1;
        recordSpeech(data, typeof clarity === "number" ? clarity : null, words, undefined, clean(said));
      }, learnerOf(request));
      return Response.json({ ok: true });
    }),

    GET("/eve/v1/flamingo/voice-status", async () => {
      const { provider } = await import("../lib/model");
      if (!kokoroHere()) {
        // On Vercel: the natural voice only while the PC answers; otherwise the device's voice.
        const pc = voiceFrom();
        // The PC answers through Tailscale Funnel in ~1 s, but 2-3 s after a quiet spell: 800 ms
        // used to call it down and leave the device's voice for the whole session.
        const up = pc ? await reachable(`${pc}/eve/v1/health`, 5_000) : false;
        return Response.json({ stt: false, sttCloud: provider() !== "ollama", tts: up, ttsEngine: "local" });
      }
      const [stt, local] = await Promise.all([reachable(`${whisperUrl()}/health`), localVoiceServer()]);
      // Speech always works: the voice server on this PC, or Kokoro inside this server.
      // sttCloud: the model itself can transcribe a recording (Gemini hears audio; a local Ollama model doesn't).
      return Response.json({ stt, sttCloud: provider() !== "ollama", tts: true, ttsEngine: local ? "local" : "server" });
    }),

    // Speech → text. Body: multipart form with "file" (audio). task=translate turns Spanish into English.
    POST("/eve/v1/flamingo/stt", async (request) => {
      const form = await request.formData();
      // No Whisper server (the deployed app): the model listens to the recording itself. On a
      // phone this hears a learner far better than the phone's own recognizer, which guesses
      // other words and misses the first ones while it starts up.
      if (!(await reachable(`${whisperUrl()}/health`))) {
        const { assessRecording, transcribeRecording } = await import("../lib/hear");
        const file = form.get("file") as Blob | null;
        if (!file || file.size < 500 || file.size > 4_000_000) return Response.json({ text: "" });
        // Practice: each word of the phrase judged (Duolingo-style). Falls back to a transcript.
        const listed = (() => {
          try {
            const w = JSON.parse(String(form.get("words") ?? "null")) as unknown;
            return Array.isArray(w) && w.length && w.length <= 40 ? w.map((x) => String(x).slice(0, 40)) : null;
          } catch {
            return null;
          }
        })();
        if (listed) {
          try {
            const judged = await assessRecording(new Uint8Array(await file.arrayBuffer()), file.type || "audio/wav", listed, learningOf(request));
            if (judged) return Response.json({ text: judged.text, language: learningOf(request), assessment: judged.words, unclear: [], words: [] });
            // An answer that didn't fit the phrase: the plain transcript below.
          } catch {
            // No answer in time (the free model is busy): asking again would only double the wait.
            return new Response("No pude escuchar la grabación. Inténtalo de nuevo.", { status: 503 });
          }
        }
        try {
          const target = form.get("target");
          const lang = learningOf(request);
          const text = await transcribeRecording(
            new Uint8Array(await file.arrayBuffer()),
            file.type || "audio/wav",
            typeof target === "string" ? target : undefined,
            lang,
          );
          return Response.json({ text, language: lang, translation: null, unclear: [], words: [] });
        } catch {
          return new Response("No pude escuchar la grabación. Inténtalo de nuevo.", { status: 503 });
        }
      }
      const out = new FormData();
      out.set("file", form.get("file") as Blob, "speech.webm");
      out.set("model", process.env.WHISPER_MODEL ?? "large-v3-turbo");
      out.set("response_format", "verbose_json");
      if (form.get("language")) out.set("language", String(form.get("language")));
      const url = `${whisperUrl()}/v1/audio/transcriptions`;
      const res = await fetch(url, { method: "POST", body: out }).catch(() => null);
      if (!res)
        return new Response("The voice server isn't running (scripts/start-voice.ps1). Try again in a moment.", {
          status: 503,
        });
      if (!res.ok) return new Response(await res.text(), { status: 502 });
      // The bundled server detects Spanish itself and includes the English translation.
      const t = (await res.json()) as {
        text: string;
        language?: string;
        translation?: string | null;
        unclear?: { word: string; probability: number }[];
        words?: { word: string; probability: number }[];
      };
      return Response.json({
        text: t.text.trim(),
        language: t.language,
        translation: t.translation ?? null,
        unclear: t.unclear ?? [],
        words: t.words ?? [],
      });
    }),

    // Loads Kokoro into this server instance ahead of time (the app calls it when it opens), so
    // Flamingo's first line doesn't wait for the model.
    GET("/eve/v1/flamingo/tts-warm", async (request) => {
      if (!kokoroHere()) return (await fromPc(request, "/eve/v1/flamingo/tts-warm")) ?? NO_VOICE();
      if (await localVoiceServer()) return Response.json({ ok: true, engine: "local" });
      try {
        await loadKokoro();
        return Response.json({ ok: true, engine: "server" });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 503 });
      }
    }),

    // Text → speech, one reply at a time. Body: { parts: string[], voice?, speed?, format? ("mp3") } (the reply split
    // into clips, and the app's sound settings). Streams each clip as soon as it's made, framed as
    // a 4-byte length + clip (WAV, or MP3 when asked), so the next clip is being made while the app plays this one: no
    // pause between sentences, and one request keeps the whole reply on the same warm server.
    POST("/eve/v1/flamingo/tts-stream", async (request) => {
      const body = (await request.json()) as { parts?: unknown; voice?: unknown; speed?: unknown; format?: unknown };
      const parts = (Array.isArray(body.parts) ? body.parts : [])
        .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
        .slice(0, 20)
        .map((p) => p.trim().slice(0, 600));
      if (!parts.length) return new Response("No text", { status: 400 });
      const { voice, speed } = voiceOptions(body);
      const format = formatOf(body);
      if (!kokoroHere()) return (await fromPc(request, "/eve/v1/flamingo/tts-stream", { parts, voice, speed, format })) ?? NO_VOICE();
      const stop = new AbortController();
      request.signal?.addEventListener("abort", () => stop.abort(), { once: true });
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          for (const [index, text] of parts.entries()) {
            if (stop.signal.aborted) return;
            try {
              const wav = new Uint8Array(await speechClip(text, voice, speed, speaks(request), format, index, stop.signal));
              const head = new Uint8Array(4);
              new DataView(head.buffer).setUint32(0, wav.byteLength);
              controller.enqueue(head);
              controller.enqueue(wav);
            } catch (err) {
              if (stop.signal.aborted) return;
              console.error("[flamingo] Kokoro failed", err);
              controller.error(err);
              return;
            }
          }
          controller.close();
        },
        cancel() {
          stop.abort(); // the learner stopped Flamingo: don't make the rest (and leave the line)
        },
      });
      return new Response(stream, { headers: { "content-type": "application/octet-stream", "cache-control": "no-store" } });
    }),

    // Text → speech for one clip. Body: { text, voice?, speed? }. Returns WAV.
    POST("/eve/v1/flamingo/tts", async (request) => {
      const body = (await request.json()) as { text?: unknown; voice?: unknown; speed?: unknown; format?: unknown };
      const text = typeof body.text === "string" ? body.text.trim().slice(0, 600) : "";
      if (!text) return new Response("No text", { status: 400 });
      const { voice, speed } = voiceOptions(body);
      if (!kokoroHere()) return (await fromPc(request, "/eve/v1/flamingo/tts", { text, voice, speed, format: formatOf(body) })) ?? NO_VOICE();
      try {
        const clip = await speechClip(text, voice, speed, speaks(request), formatOf(body), 0, request.signal);
        return new Response(clip, { headers: { "content-type": audioType(clip), "cache-control": "no-store" } });
      } catch (err) {
        console.error("[flamingo] Kokoro failed", err);
        return new Response("The voice isn't available right now", { status: 503 });
      }
    }),
  ],
});
