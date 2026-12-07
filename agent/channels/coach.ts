import { defineChannel, GET, POST } from "eve/channels";
import { progressSummary, readData, today } from "../lib/store";

/**
 * Coach's own HTTP routes, used by the web app:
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
    GET("/eve/v1/coach/progress", async () => {
      const data = await readData();
      return Response.json({
        ...progressSummary(data),
        mistakes: data.mistakes,
        vocab: data.vocab,
        sessions: data.sessions,
        practiceDays: data.practiceDays,
        challenges: data.challenges.slice(-14),
      });
    }),

    // Asks the planner (through Coach) for a new weekly plan or today's challenge.
    POST("/eve/v1/coach/plan/:kind", async (_request, { from, params }) => {
      const prompt =
        params.kind === "challenge"
          ? "Ask the planner subagent to create today's speaking challenge. Then end."
          : "Ask the planner subagent to review the learner's progress and create a new weekly study plan. Then end.";
      const delivery = await from(`dashboard-${params.kind}-${today()}-${Date.now()}`).send(prompt, {
        auth: null,
      });
      return Response.json(delivery, { status: 202 });
    }),

    GET("/eve/v1/coach/voice-status", async () => {
      const [stt, tts] = await Promise.all([
        reachable(`${whisperUrl()}/health`),
        reachable(`${kokoroUrl()}/health`),
      ]);
      return Response.json({ stt, tts });
    }),

    // Speech → text. Body: multipart form with "file" (audio). task=translate turns Spanish into English.
    POST("/eve/v1/coach/stt", async (request) => {
      const form = await request.formData();
      const out = new FormData();
      out.set("file", form.get("file") as Blob, "speech.webm");
      out.set("model", process.env.WHISPER_MODEL ?? "Systran/faster-whisper-small");
      out.set("response_format", "verbose_json");
      const url = `${whisperUrl()}/v1/audio/transcriptions`;
      const res = await fetch(url, { method: "POST", body: out });
      if (!res.ok) return new Response(await res.text(), { status: 502 });
      const transcript = (await res.json()) as { text: string; language?: string };

      // If the learner spoke Spanish, also get the English translation.
      let translation: string | null = null;
      if (transcript.language && !transcript.language.startsWith("en")) {
        out.set("response_format", "json");
        const tr = await fetch(`${whisperUrl()}/v1/audio/translations`, { method: "POST", body: out });
        if (tr.ok) translation = ((await tr.json()) as { text: string }).text;
      }
      return Response.json({ text: transcript.text.trim(), language: transcript.language, translation });
    }),

    // Text → speech. Body: { text }. Returns audio (WAV from the bundled server).
    POST("/eve/v1/coach/tts", async (request) => {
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
