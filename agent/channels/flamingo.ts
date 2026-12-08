import { defineChannel, GET, POST } from "eve/channels";
import { markPracticed, progressSummary, readData, recordSpeech, today, updateData } from "../lib/store";

/**
 * Flamingo's own HTTP routes, used by the web app:
 * - dashboard data and "regenerate plan/challenge" buttons
 * - proxies to the local voice services (Whisper STT and Kokoro TTS), so the browser
 *   only talks to one origin. Both speak the OpenAI audio API (e.g. speaches, Kokoro-FastAPI).
 */

// Both default to the bundled voice-server/ (scripts/start-voice.ps1), which serves STT and TTS.
const whisperUrl = () => process.env.WHISPER_URL ?? "http://localhost:8000";
const kokoroUrl = () => process.env.KOKORO_URL ?? "http://localhost:8000";

async function reachable(url: string) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(800) });
    return res.status < 500;
  } catch {
    return false;
  }
}

export default defineChannel({
  routes: [
    GET("/eve/v1/flamingo/progress", async () => {
      const data = await readData();
      return Response.json({
        ...progressSummary(data),
        mistakes: data.mistakes,
        vocab: data.vocab,
        sessions: data.sessions,
        practiceDays: data.practiceDays,
        challenges: data.challenges.slice(-14),
        clarityTrend: data.clarity.slice(-24).map((c) => Math.round(c.score * 100)),
      });
    }),

    // Asks the planner (through Flamingo) for a new weekly plan or today's challenge.
    POST("/eve/v1/flamingo/plan/:kind", async (_request, { from, params }) => {
      const prompt =
        params.kind === "challenge"
          ? "Ask the planner subagent to create today's speaking challenge. Then end."
          : "Ask the planner subagent to review the learner's progress and create a new weekly study plan. Then end.";
      const delivery = await from(`dashboard-${params.kind}-${today()}-${Date.now()}`).send(prompt, {
        auth: null,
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
          system:
            "Translate the English text into natural, neutral Latin American Spanish: use 'tú', no regional " +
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
        return Response.json({ translation: spanishMarks(clean) });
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
      const cached = (await readData()).pronunciation.find((p) => p.word === key)?.tip;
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
      });
      return Response.json({ tip });
    }),

    // Next phrase for pronunciation practice: random, at the learner's level, aimed at their hard sounds.
    POST("/eve/v1/flamingo/phrase", async (request) => {
      const { recent } = (await request.json().catch(() => ({}))) as { recent?: string[] };
      const { pickPhrase } = await import("../lib/phrases");
      const p = progressSummary(await readData());
      return Response.json(pickPhrase({ cefr: p.cefr, hardWords: p.hardWords.map((w) => w.word), recent }));
    }),

    // Pronunciation scores that arrive after the message was already sent (Whisper runs in the
    // background while the conversation goes on). Body: { clarity, unclear: string[] }.
    POST("/eve/v1/flamingo/speech-score", async (request) => {
      const { clarity, unclear } = (await request.json()) as { clarity?: number; unclear?: string[] };
      const words = (unclear ?? []).map((w) => w.toLowerCase().replace(/[^a-z'-]/g, "")).filter((w) => w.length > 1);
      await updateData((data) => {
        markPracticed(data); // passed practice phrases never reach the agent, but they count
        recordSpeech(data, typeof clarity === "number" ? clarity : null, words);
      });
      return Response.json({ ok: true });
    }),

    GET("/eve/v1/flamingo/voice-status", async () => {
      const [stt, tts] = await Promise.all([
        reachable(`${whisperUrl()}/health`),
        reachable(`${kokoroUrl()}/health`),
      ]);
      return Response.json({ stt, tts });
    }),

    // Speech → text. Body: multipart form with "file" (audio). task=translate turns Spanish into English.
    POST("/eve/v1/flamingo/stt", async (request) => {
      const form = await request.formData();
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

    // Text → speech. Body: { text }. Returns audio (WAV from the bundled server).
    POST("/eve/v1/flamingo/tts", async (request) => {
      const { text } = (await request.json()) as { text: string };
      const res = await fetch(`${kokoroUrl()}/v1/audio/speech`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: process.env.KOKORO_MODEL ?? "kokoro",
          voice: process.env.KOKORO_VOICE ?? "af_heart",
          input: text,
          response_format: "wav",
        }),
      });
      if (!res.ok) return new Response(await res.text(), { status: 502 });
      return new Response(res.body, {
        headers: { "content-type": res.headers.get("content-type") ?? "audio/wav" },
      });
    }),
  ],
});

/** Small models often forget the opening ¿ and ¡ of Spanish: add them to each sentence that lacks one. */
function spanishMarks(text: string) {
  return text
    .split(/(?<=[.!?…])\s+/)
    .map((sentence) => {
      const end = sentence.trimEnd().at(-1);
      const open = end === "?" ? "¿" : end === "!" ? "¡" : "";
      if (!open || sentence.includes(open)) return sentence;
      // after a lead-in like "Pregunta rápida:" the question starts after the colon
      const colon = sentence.lastIndexOf(": ");
      return colon >= 0 ? `${sentence.slice(0, colon + 2)}${open}${sentence.slice(colon + 2)}` : `${open}${sentence}`;
    })
    .join(" ");
}
