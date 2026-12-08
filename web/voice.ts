/**
 * Voice I/O. Two listening engines, chosen in the UI:
 * - "whisper": Whisper large-v3-turbo on this PC (private, offline), via /eve/v1/flamingo/stt.
 * - "browser": Chrome/Edge speech recognition (Google's cloud model, free, very good with
 *   accents, shows your words live while you talk).
 * Speaking: Kokoro on this PC via /eve/v1/flamingo/tts; when deployed, Kokoro inside the browser
 * (browserVoice.ts) once its model is downloaded; otherwise the browser's own English voice.
 * Voice, speed, volume and natural-vs-fast come from the sound settings (sound.ts).
 */

import { browserVoiceReady, sentences, synthesize } from "./browserVoice";
import { meterAudio, meterMic, meterStream, stopMeter } from "./meter";
import { getSound, type Sound } from "./sound";

export type VoiceStatus = { stt: boolean; tts: boolean };
export type Engine = "whisper" | "browser";

export async function getVoiceStatus(): Promise<VoiceStatus> {
  try {
    const res = await fetch("/eve/v1/flamingo/voice-status");
    return (await res.json()) as VoiceStatus;
  } catch {
    return { stt: false, tts: false };
  }
}

export type Heard = {
  text: string;
  translation?: string | null;
  language?: string;
  /** Words Whisper heard with low confidence: likely pronunciation problems. */
  unclear?: { word: string; probability: number }[];
  /** Every word with how clearly it was heard (Whisper only). */
  words?: WordScore[];
  /** How clearly the whole sentence was heard, 0..1. */
  clarity?: number;
  /**
   * Fast mode: `text` is the instant browser transcript and Whisper's scored version arrives
   * here later (colors and pronunciation stats fill in after the message is already sent).
   */
  scoring?: Promise<Heard | null>;
};

export type StopOptions = {
  /** Return the live transcript right away and score with Whisper in the background. */
  fast?: boolean;
  /** Known language ("en" in pronunciation practice): Whisper skips detection, faster. */
  language?: "en";
};

export type WordScore = { word: string; probability: number };

// ---------- Speech → text ----------

export interface Listener {
  stop(options?: StopOptions): Promise<Heard | null>;
  cancel(): void;
}

/*
 * Never both at once: the mic must not record Flamingo's own voice (it would transcribe it and
 * answer itself). Speaking is refused while the mic is open, and the mic waits until Flamingo
 * has finished plus a short tail (speaker / Bluetooth latency and room echo).
 */
const ECHO_TAIL_MS = 450;
let micOpen = false;
let speakingNow = false;
let lastSpeechEnd = 0;
let speechGen = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function startListening(engine: Engine, onInterim: (text: string) => void): Promise<Listener> {
  stopSpeaking();
  while (speakingNow || performance.now() < lastSpeechEnd + ECHO_TAIL_MS)
    await sleep(Math.max(40, lastSpeechEnd + ECHO_TAIL_MS - performance.now()));
  const inner = await (engine === "whisper" ? startRecorder(onInterim) : startBrowserRecognition(onInterim));
  micOpen = true;
  return {
    stop(options) {
      micOpen = false;
      return inner.stop(options);
    },
    cancel() {
      micOpen = false;
      inner.cancel();
    },
  };
}

/**
 * Whisper is accurate and scores every word, but only answers after you stop. While recording,
 * Chrome/Edge recognition (if available) runs alongside just to show your words live, in gray.
 */
function livePreview(onInterim: (text: string) => void) {
  const w = window as unknown as Record<string, (new () => SpeechRecognitionLike) | undefined>;
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) return () => {};
  let stopped = false;
  let done = "";
  let rec: SpeechRecognitionLike;
  const start = () => {
    rec = new Ctor();
    rec.lang = "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    let fin = "";
    rec.onresult = (e) => {
      let interim = "";
      fin = "";
      for (const r of Array.from(e.results)) {
        if (r.isFinal) fin += r[0].transcript + " ";
        else interim += r[0].transcript;
      }
      if (!stopped) onInterim((done + fin + interim).replace(/\s+/g, " ").trim());
    };
    rec.onerror = () => {};
    rec.onend = () => {
      done += fin;
      if (!stopped) start();
    };
    try {
      rec.start();
    } catch {
      /* the preview is optional */
    }
  };
  start();
  return () => {
    stopped = true;
    rec.abort();
  };
}

async function startRecorder(onInterim: (text: string) => void): Promise<Listener> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  });
  let preview = "";
  const stopPreview = livePreview((text) => {
    preview = text;
    onInterim(text);
  });
  meterStream(stream);
  const recorder = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => chunks.push(e.data);
  recorder.start();
  const release = () => {
    stopPreview();
    stopMeter();
    stream.getTracks().forEach((t) => t.stop());
  };
  return {
    cancel() {
      recorder.onstop = release;
      recorder.stop();
    },
    stop: (options: StopOptions = {}) =>
      new Promise((resolve, reject) => {
        recorder.onstop = () => {
          release();
          const blob = new Blob(chunks, { type: recorder.mimeType });
          if (blob.size < 2000) return resolve(null);
          const scoring = transcribe(blob, options.language);
          const quick = preview.replace(/\s+/g, " ").trim();
          if (options.fast && quick) return resolve({ text: quick, scoring: scoring.catch(() => null) });
          scoring.then(resolve, reject);
        };
        recorder.stop();
      }),
  };
}

/** Whisper on this PC: text plus a confidence for every word. */
async function transcribe(blob: Blob, language?: "en"): Promise<Heard | null> {
  const form = new FormData();
  form.set("file", blob, "speech.webm");
  if (language) form.set("language", language);
  const res = await fetch("/eve/v1/flamingo/stt", { method: "POST", body: form });
  if (!res.ok) throw new Error(await res.text());
  const heard = (await res.json()) as Heard;
  // Only English is scored: a Spanish sentence has no pronunciation to grade.
  if (heard.language === "en" && heard.words?.length)
    heard.clarity = heard.words.reduce((a, w) => a + w.probability, 0) / heard.words.length;
  return heard.text ? heard : null;
}

type Alternative = { transcript: string; confidence: number };
type Result = ArrayLike<Alternative> & { isFinal: boolean };
type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: (e: { results: ArrayLike<Result> }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
  start(): void;
  stop(): void;
  abort(): void;
};

export function browserSttAvailable() {
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition ?? w.webkitSpeechRecognition);
}

function startBrowserRecognition(onInterim: (text: string) => void): Promise<Listener> {
  const w = window as unknown as Record<string, (new () => SpeechRecognitionLike) | undefined>;
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) return Promise.reject(new Error("This browser has no speech recognition. Use Chrome or Edge, or switch to Whisper."));

  void meterMic().catch(() => {});
  // Chrome stops recognition after a long pause; restart it so slow speakers aren't cut off.
  let finalText = "";
  let interim = "";
  const confidences: number[] = [];
  let stopping = false;
  let error: string | null = null;
  let rec: SpeechRecognitionLike;
  let resolveEnded: () => void = () => {};
  const ended = new Promise<void>((r) => (resolveEnded = r));

  const start = () => {
    rec = new Ctor();
    rec.lang = "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      let fin = "";
      interim = "";
      const conf: number[] = [];
      for (const r of Array.from(e.results)) {
        if (r.isFinal) {
          fin += r[0].transcript + " ";
          if (r[0].confidence > 0) conf.push(r[0].confidence);
        } else interim += r[0].transcript;
      }
      (rec as unknown as { _conf: number[] })._conf = conf;
      onInterim((finalText + fin + interim).trim());
      // Keep finals from this recognizer instance; they're merged on restart/stop.
      (rec as unknown as { _final: string })._final = fin;
    };
    rec.onerror = (e) => {
      if (e.error !== "no-speech" && e.error !== "aborted") error = e.error;
    };
    rec.onend = () => {
      finalText += ((rec as unknown as { _final?: string })._final ?? "") + (stopping ? interim : "");
      confidences.push(...((rec as unknown as { _conf?: number[] })._conf ?? []));
      interim = "";
      if (stopping || error) resolveEnded();
      else start();
    };
    rec.start();
  };
  start();

  return Promise.resolve({
    cancel() {
      stopping = true;
      stopMeter();
      rec.abort();
    },
    async stop() {
      stopping = true;
      stopMeter();
      rec.stop();
      await ended;
      if (error === "not-allowed") throw new Error("Microphone blocked: allow it in the browser's address bar.");
      if (error === "network") throw new Error("Chrome speech recognition needs internet. Switch to Whisper (local).");
      if (error) throw new Error(`Speech recognition: ${error}`);
      const text = finalText.replace(/\s+/g, " ").trim();
      if (!text) return null;
      const clarity = confidences.length ? confidences.reduce((a, c) => a + c, 0) / confidences.length : undefined;
      return { text, clarity };
    },
  });
}

// ---------- Text → speech ----------

let current: HTMLAudioElement | null = null;

export function stopSpeaking() {
  speechGen++; // a reply still being synthesized won't start playing
  if (speakingNow) lastSpeechEnd = performance.now();
  speakingNow = false;
  current?.pause();
  current = null;
  stopMeter();
  speechSynthesis.cancel();
}

export function cleanForSpeech(text: string) {
  return text
    .replace(/[*_`#>"]/g, "")
    .replace(/\p{Extended_Pictographic}️?/gu, "")
    .trim();
}

/**
 * Speaks a reply. Resolves when it finishes. `metered` says whether the orb can follow the
 * real audio (Kokoro) or should use a synthetic pulse (browser voice).
 */
export async function speak(text: string, useLocal: boolean, onStart?: (metered: boolean) => void) {
  stopSpeaking();
  const clean = cleanForSpeech(text);
  if (!clean || micOpen) return;
  const gen = speechGen;
  speakingNow = true;
  try {
    await speakNow(clean, useLocal, gen, onStart);
  } finally {
    if (gen === speechGen) {
      speakingNow = false;
      lastSpeechEnd = performance.now();
    }
  }
}

/**
 * The nicest English voice this browser has. Browsers load their voice list asynchronously, and
 * an utterance spoken before it arrives uses the system default voice: on a Spanish computer
 * that's a Spanish voice reading English. So wait for the list (briefly), then rank the voices:
 * neural US voices first (Edge's "Online (Natural)", Chrome's Google voices, Apple's premium
 * ones), then any US voice, then any English voice.
 */
const chosenVoice = new Map<string, SpeechSynthesisVoice | null>();
async function englishVoice(accent: "us" | "gb"): Promise<SpeechSynthesisVoice | null> {
  if (chosenVoice.has(accent)) return chosenVoice.get(accent)!;
  let voices = speechSynthesis.getVoices();
  if (!voices.length) {
    await new Promise<void>((resolve) => {
      const done = () => resolve();
      speechSynthesis.addEventListener("voiceschanged", done, { once: true });
      setTimeout(done, 1500);
    });
    voices = speechSynthesis.getVoices();
  }
  const english = voices.filter((v) => /^en[-_]/i.test(v.lang) || v.lang === "en");
  if (!english.length) return null;
  const wanted = (v: SpeechSynthesisVoice) => new RegExp(`^en[-_]${accent}$`, "i").test(v.lang);
  const rank = (v: SpeechSynthesisVoice) => {
    let score = 0;
    if (/natural|neural|premium|enhanced/i.test(v.name)) score += 8;
    if (/\b(aria|jenny|ava|emma|andrew|brian|michelle|samantha|sonia|ryan|libby|google (us|uk) english)\b/i.test(v.name)) score += 4;
    if (/google/i.test(v.name)) score += 2;
    if (wanted(v)) score += 3;
    if (v.localService === false) score += 1; // cloud voices tend to sound more natural
    return score;
  };
  const best = english.sort((a, b) => rank(b) - rank(a))[0] ?? null;
  chosenVoice.set(accent, best);
  return best;
}

/** Plays one audio clip; resolves when it ends or is stopped. Feeds the orb's level meter. */
async function playBlob(blob: Blob, volume: number, onStart?: (metered: boolean) => void) {
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  current = audio;
  try {
    meterAudio(audio, volume);
  } catch {
    /* metering is cosmetic */
  }
  const ended = new Promise<void>((r) => {
    audio.onended = () => r();
    audio.onpause = () => r();
  });
  try {
    await audio.play();
    onStart?.(true);
    await ended;
  } finally {
    stopMeter();
    URL.revokeObjectURL(url);
  }
}

async function speakNow(clean: string, useLocal: boolean, gen: number, onStart?: (metered: boolean) => void) {
  const stopped = () => gen !== speechGen || micOpen; // stopped (or the mic opened) meanwhile
  const sound: Sound = getSound();
  const natural = sound.quality === "natural";

  // 1. Kokoro on the local voice server.
  if (useLocal && natural) {
    try {
      const res = await fetch("/eve/v1/flamingo/tts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: clean, voice: sound.voice, speed: sound.speed }),
      });
      if (!res.ok) throw new Error(await res.text());
      const blob = await res.blob();
      if (stopped()) return;
      await playBlob(blob, sound.volume, onStart);
      return;
    } catch (err) {
      console.warn("Local TTS failed, using the browser voice", err);
    }
  }

  // 2. Kokoro inside the browser (deployed version), sentence by sentence: the next sentence is
  //    synthesized while the current one plays, so long replies start quickly.
  if (!useLocal && natural && browserVoiceReady()) {
    const parts = sentences(clean);
    let started = false;
    try {
      const make = (text: string) => synthesize(text, sound.voice, sound.speed);
      let next = make(parts[0]!);
      for (let i = 0; i < parts.length; i++) {
        const blob = await next;
        if (i + 1 < parts.length) {
          next = make(parts[i + 1]!);
          next.catch(() => {}); // handled on the next loop turn (or dropped if stopped)
        }
        if (stopped()) return;
        await playBlob(blob, sound.volume, started ? undefined : onStart);
        started = true;
      }
      return;
    } catch (err) {
      console.warn("Kokoro in the browser failed, using the browser voice", err);
      if (started || stopped()) return;
    }
  }

  // 3. The browser's own voice.
  const voice = await englishVoice(sound.voice.startsWith("b") ? "gb" : "us");
  if (gen !== speechGen || micOpen) return;
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = voice?.lang ?? "en-US";
  if (voice) u.voice = voice;
  u.rate = 0.97 * sound.speed;
  u.volume = sound.volume;
  await new Promise<void>((resolve) => {
    u.onstart = () => onStart?.(false);
    u.onend = () => resolve();
    u.onerror = () => resolve();
    speechSynthesis.speak(u);
  });
}
