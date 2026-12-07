/**
 * Voice I/O with two engines:
 * - "local": Whisper (STT) + Kokoro (TTS) running on this PC, through Coach's /eve/v1/coach routes.
 * - "browser": the browser's Web Speech API (free, works in Chrome/Edge, used when deployed).
 */

export type VoiceStatus = { stt: boolean; tts: boolean };

export async function getVoiceStatus(): Promise<VoiceStatus> {
  try {
    const res = await fetch("/eve/v1/coach/voice-status");
    return (await res.json()) as VoiceStatus;
  } catch {
    return { stt: false, tts: false };
  }
}

export type Heard = { text: string; translation?: string | null; language?: string };

// ---------- Speech → text ----------

export interface Listener {
  stop(): Promise<Heard | null>;
}

export async function startListening(useLocal: boolean): Promise<Listener> {
  return useLocal ? startRecorder() : startBrowserRecognition();
}

async function startRecorder(): Promise<Listener> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const recorder = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => chunks.push(e.data);
  recorder.start();
  return {
    stop: () =>
      new Promise((resolve, reject) => {
        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(chunks, { type: recorder.mimeType });
          if (blob.size < 2000) return resolve(null);
          const form = new FormData();
          form.set("file", blob, "speech.webm");
          try {
            const res = await fetch("/eve/v1/coach/stt", { method: "POST", body: form });
            if (!res.ok) throw new Error(await res.text());
            const heard = (await res.json()) as Heard;
            resolve(heard.text ? heard : null);
          } catch (err) {
            reject(err);
          }
        };
        recorder.stop();
      }),
  };
}

type SpeechRecognitionCtor = new () => {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
  start(): void;
  stop(): void;
};

export function browserSttAvailable() {
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition ?? w.webkitSpeechRecognition);
}

function startBrowserRecognition(): Promise<Listener> {
  const w = window as unknown as Record<string, SpeechRecognitionCtor | undefined>;
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) return Promise.reject(new Error("This browser has no speech recognition. Use Chrome or Edge, or type."));
  const rec = new Ctor();
  rec.lang = "en-US";
  rec.continuous = true;
  rec.interimResults = false;
  let text = "";
  let error: string | null = null;
  rec.onresult = (e) => {
    text = Array.from(e.results)
      .map((r) => r[0].transcript)
      .join(" ");
  };
  rec.onerror = (e) => {
    if (e.error !== "no-speech" && e.error !== "aborted") error = e.error;
  };
  const ended = new Promise<void>((resolve) => (rec.onend = () => resolve()));
  rec.start();
  return Promise.resolve({
    async stop() {
      rec.stop();
      await ended;
      if (error) throw new Error(`Speech recognition: ${error}`);
      return text.trim() ? { text: text.trim() } : null;
    },
  });
}

// ---------- Text → speech ----------

let current: HTMLAudioElement | null = null;

export function stopSpeaking() {
  current?.pause();
  current = null;
  speechSynthesis.cancel();
}

export async function speak(text: string, useLocal: boolean) {
  stopSpeaking();
  const clean = text.replace(/[*_`#>]/g, "").trim();
  if (!clean) return;
  if (useLocal) {
    try {
      const res = await fetch("/eve/v1/coach/tts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: clean }),
      });
      if (!res.ok) throw new Error(await res.text());
      const audio = new Audio(URL.createObjectURL(await res.blob()));
      current = audio;
      await audio.play();
      return;
    } catch (err) {
      console.warn("Local TTS failed, using the browser voice", err);
    }
  }
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = "en-US";
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
  const preferred =
    voices.find((v) => /natural|neural|online/i.test(v.name)) ??
    voices.find((v) => /google us english|samantha|aria|jenny/i.test(v.name)) ??
    voices[0];
  if (preferred) u.voice = preferred;
  u.rate = 0.97;
  speechSynthesis.speak(u);
}
