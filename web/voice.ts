/**
 * Voice I/O. Two listening engines, chosen in the UI:
 * - "whisper": Whisper large-v3-turbo on this PC (private, offline), via /eve/v1/flamingo/stt.
 * - "browser": Chrome/Edge speech recognition (Google's cloud model, free, very good with
 *   accents, shows your words live while you talk).
 * Speaking: Kokoro via /eve/v1/flamingo/tts (the voice server on this PC, or Kokoro inside the
 * app's server when deployed), sentence by sentence; the device's own English voice as a fallback.
 * Voice, speed, volume and natural-vs-fast come from the sound settings (sound.ts).
 */

import { sentences } from "./sentences";
import { tr } from "./i18n";
import { Transcript, type RecognitionResult } from "./transcript";
import { isIOS, isMobile } from "./device";
import { audioContext, meterAudio, meterMic, meterStream, stopMeter } from "./meter";
import { getSound, type Sound } from "./sound";
import { transcribeLiteral } from "./literal";
import { learning } from "./learner";
import { cleanForSpeech } from "./lines";
import { phraseWords } from "./practice";
import recorded from "./voice-clips.json";

export { cleanForSpeech };

export type VoiceStatus = {
  stt: boolean;
  /** The server's model can transcribe a recording (the deployed app): used for practice on phones. */
  sttCloud?: boolean;
  tts: boolean;
  ttsEngine?: "local" | "server";
};
/** "literal": wav2vec2 on this device, practice only (literal.ts). */
export type Engine = "whisper" | "browser" | "literal";

export async function getVoiceStatus(): Promise<VoiceStatus> {
  try {
    const res = await fetch("/eve/v1/flamingo/voice-status");
    return (await res.json()) as VoiceStatus;
  } catch {
    // A hiccup (a new version going live, a tunnel): Kokoro lives in the app's own server, so the
    // voice stays on. Saying "no voice" here used to leave the robotic device voice for the session.
    return { stt: false, tts: true };
  }
}

export type Heard = {
  text: string;
  /** Practice: how each word of the phrase sounded, judged by the server's model (in order). */
  assessment?: { verdict: "good" | "unsure" | "bad" | "missing"; heardAs?: string; tip?: string }[];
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
  /** Spelled as it sounded (the literal ear): compare letters, not just whole words. */
  literal?: boolean;
};

export type StopOptions = {
  /** Return the live transcript right away and score with Whisper in the background. */
  fast?: boolean;
  /** Known language ("en" in pronunciation practice): Whisper skips detection, faster. */
  language?: "en" | "es";
  /** The phrase being practiced: of the recognizer's readings, keep the closest to it. */
  target?: string;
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
/** Bumped whenever Flamingo starts to speak: a mic that was still opening gives up. */
let micGen = 0;
let speakingNow = false;
let lastSpeechEnd = 0;
let speechGen = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The mic gave way to Flamingo's voice before it finished opening: nothing went wrong. */
export class MicYielded extends Error {
  constructor() {
    super("");
    this.name = "MicYielded";
  }
}

/**
 * Opens the mic. `onFail` reports a problem that shows up while listening (mic blocked or busy,
 * no internet for Chrome's recognizer), so the app can close the mic and say why.
 */
export async function startListening(
  engine: Engine,
  onInterim: (text: string) => void,
  onFail?: (message: string) => void,
): Promise<Listener> {
  stopSpeaking();
  const gen = micGen;
  while (speakingNow || performance.now() < lastSpeechEnd + ECHO_TAIL_MS)
    await sleep(Math.max(40, lastSpeechEnd + ECHO_TAIL_MS - performance.now()));
  // The recognizer closed by itself (a long silence, an error): the mic is no longer open. Without
  // this, Flamingo stayed silent from then on, since it never talks over an open mic.
  const failed = (message: string) => {
    micOpen = false;
    stopMeter("mic");
    onFail?.(message);
  };
  const inner = await (engine === "whisper"
    ? // Phones can't share the mic with the browser's recognizer: no live words there.
      startRecorder(onInterim, (blob, o) => transcribe(blob, o.language, o.target), !isMobile)
    : engine === "literal"
      ? startRecorder(
          onInterim,
          (blob) => transcribeLiteral(blob),
          // Phones can't share the mic with Chrome's recognizer: no live words there, the meter
          // tells when you stop talking.
          !isMobile,
        )
      : startBrowserRecognition(onInterim, failed));
  // Flamingo started speaking while the mic was still opening (permission, a slow phone): its
  // turn comes first. The mic closes again instead of recording Flamingo's own voice.
  if (gen !== micGen) {
    inner.cancel();
    throw new MicYielded();
  }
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
    rec.lang = learning === "es" ? "es-MX" : "en-US";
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

/** Records the mic and reads it afterwards (Whisper on this PC, or the literal ear). */
async function startRecorder(
  onInterim: (text: string) => void,
  read: (blob: Blob, options: StopOptions) => Promise<Heard | null>,
  preview_ = true,
): Promise<Listener> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  });
  let preview = "";
  const stopPreview = preview_
    ? livePreview((text) => {
        preview = text;
        onInterim(text);
      })
    : () => {};
  meterStream(stream);
  const recorder = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => chunks.push(e.data);
  recorder.start();
  const release = () => {
    stopPreview();
    stopMeter("mic");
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
          const scoring = read(blob, options);
          const quick = preview.replace(/\s+/g, " ").trim();
          if (options.fast && quick) return resolve({ text: quick, scoring: scoring.catch(() => null) });
          scoring.then(resolve, reject);
        };
        recorder.stop();
      }),
  };
}

/** Whisper on this PC: text plus a confidence for every word. */
/**
 * A recording as a small WAV (16 kHz mono): every phone records in its own format (WebM on
 * Android, MP4 on iPhone), and this one every listener understands. About 30 KB per second.
 * Null when the browser can't decode its own recording: the original is sent then.
 */
async function toWav(blob: Blob): Promise<Blob | null> {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx || typeof OfflineAudioContext === "undefined") return null;
  const ctx = new Ctx();
  try {
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    const rate = 16_000;
    const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start();
    const samples = (await offline.startRendering()).getChannelData(0);
    const out = new DataView(new ArrayBuffer(44 + samples.length * 2));
    const ascii = (at: number, text: string) => [...text].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
    ascii(0, "RIFF");
    out.setUint32(4, 36 + samples.length * 2, true);
    ascii(8, "WAVEfmt ");
    out.setUint32(16, 16, true);
    out.setUint16(20, 1, true);
    out.setUint16(22, 1, true);
    out.setUint32(24, rate, true);
    out.setUint32(28, rate * 2, true);
    out.setUint16(32, 2, true);
    out.setUint16(34, 16, true);
    ascii(36, "data");
    out.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]!));
      out.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Blob([out], { type: "audio/wav" });
  } catch {
    return null;
  } finally {
    void ctx.close();
  }
}

async function transcribe(blob: Blob, language?: "en" | "es", target?: string): Promise<Heard | null> {
  const wav = await toWav(blob);
  const form = new FormData();
  if (wav) form.set("file", wav, "speech.wav");
  else form.set("file", blob, "speech.webm");
  if (language) form.set("language", language);
  if (target) {
    form.set("target", target); // the phrase being practiced: slang said right isn't heard as other words
    form.set("words", JSON.stringify(phraseWords(target))); // ...and each of its words gets judged
  }
  const res = await fetch("/eve/v1/flamingo/stt", { method: "POST", body: form, signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(await res.text());
  const heard = (await res.json()) as Heard;
  // Only English is scored: a Spanish sentence has no pronunciation to grade.
  if (heard.language === "en" && heard.words?.length)
    heard.clarity = heard.words.reduce((a, w) => a + w.probability, 0) / heard.words.length;
  return heard.text ? heard : null;
}

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: (e: { results: ArrayLike<RecognitionResult> }) => void;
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

/** The recognizer closes by itself after this long with nothing said (manual mode; hands-free closes sooner). */
const IDLE_CLOSE_MS = 20_000;

/** Firefox (desktop and Android) and some in-app browsers can't turn speech into text. */
export const NO_RECOGNITION =
  tr("Este navegador no reconoce la voz (Firefox no lo permite). Abre Flamingo en Chrome, Edge o Safari; en el chat también puedes tocar «Escribir».");

/** What went wrong with Chrome's recognizer, for the learner (neutral Spanish). */
export function recognitionMessage(error: string) {
  if (error === "not-allowed" || error === "service-not-allowed")
    return tr("El micrófono está bloqueado: permítelo desde el candado de la barra de direcciones.");
  if (error === "audio-capture") return tr("No puedo usar el micrófono: puede que otra app lo esté usando.");
  if (error === "network") return tr("El reconocimiento de voz necesita conexión a internet.");
  return `Reconocimiento de voz: ${error}`;
}

function startBrowserRecognition(onInterim: (text: string) => void, onFail?: (message: string) => void): Promise<Listener> {
  const w = window as unknown as Record<string, (new () => SpeechRecognitionLike) | undefined>;
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) return Promise.reject(new Error(NO_RECOGNITION));

  // The level meter opens the mic a second time. Computers share it; on a phone the recognizer
  // would get no sound at all, so phones go without the meter (hands-free uses the text instead).
  if (!isMobile) void meterMic().catch(() => {});
  // Chrome stops recognition after a long pause (after every phrase on Android); restart it so
  // slow speakers aren't cut off, and add up the text (transcript.ts).
  const heard = new Transcript();
  const openedAt = performance.now();
  let stopping = false;
  let error: string | null = null;
  let rec: SpeechRecognitionLike;
  let resolveEnded: () => void = () => {};
  const ended = new Promise<void>((r) => (resolveEnded = r));

  const start = () => {
    rec = new Ctor();
    rec.lang = learning === "es" ? "es-MX" : "en-US";
    // Android repeats earlier words in continuous mode; one phrase per recognizer (restarted
    // below) gives clean text there.
    rec.continuous = !isMobile;
    rec.interimResults = true;
    rec.maxAlternatives = 5; // practice keeps the reading closest to the phrase (transcript.ts)
    rec.onresult = (e) => {
      heard.result(e.results);
      onInterim(heard.text);
    };
    rec.onerror = (e) => {
      if (e.error !== "no-speech" && e.error !== "aborted") error = e.error;
    };
    rec.onend = () => {
      heard.end();
      if (stopping) resolveEnded();
      else if (error) {
        resolveEnded();
        onFail?.(recognitionMessage(error));
      } else if (!heard.text && performance.now() - openedAt > IDLE_CLOSE_MS) {
        // Nothing said for a long while: close quietly instead of restarting again and again
        // (on Android every restart beeps and lights the mic up).
        resolveEnded();
        onFail?.("");
      } else start();
    };
    rec.start();
  };
  start();

  return Promise.resolve({
    cancel() {
      stopping = true;
      stopMeter("mic");
      rec.abort();
    },
    async stop(options: StopOptions = {}) {
      stopping = true;
      stopMeter("mic");
      rec.stop();
      // Android sometimes never fires onend after stop(): don't wait forever for it.
      await Promise.race([ended, sleep(1500)]);
      const text = options.target ? heard.textFor(options.target) : heard.text;
      if (error && !text) throw new Error(recognitionMessage(error));
      if (!text) return null;
      return { text, clarity: heard.clarity };
    },
  });
}

// ---------- Text → speech ----------

let current: HTMLAudioElement | null = null;
let lastCancel = 0;

/**
 * One <audio> element plays every clip. Phones only let a page make sound from a tap; an element
 * that played once inside a tap may play again later by itself, a brand-new one may not. Flamingo
 * speaks a moment AFTER the tap (the phrase and its audio are fetched first), so with a new
 * element per clip the phone refused the sound and Flamingo stayed silent, or the robotic device
 * voice took over. This one is unlocked on the first touch and reused.
 */
let player: HTMLAudioElement | null = null;
let unlocked = false;
// 50 ms of silence (8-bit mono WAV).
const SILENCE = "data:audio/wav;base64,UklGRrQBAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YZABAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA";

function getPlayer() {
  if (!player) {
    player = new Audio();
    player.preload = "auto";
    player.setAttribute("playsinline", "");
  }
  return player;
}

/** Call inside a tap or key press: from then on Flamingo may speak whenever its line is ready. */
export function unlockVoice() {
  if (typeof Audio === "undefined") return;
  audioContext(); // wakes Web Audio up too (suspended until a touch, or after a call)
  if (unlocked || speakingNow) return;
  unlocked = true;
  const p = getPlayer();
  p.src = SILENCE;
  void p.play().catch(() => {});
  // The device voice (the fallback) has the same rule on iPhone: its first line must come from a tap.
  const synth = deviceVoice();
  if (isIOS && synth && typeof SpeechSynthesisUtterance !== "undefined" && !synth.speaking) synth.speak(new SpeechSynthesisUtterance(""));
}
if (typeof document !== "undefined")
  for (const type of ["touchend", "click", "keydown"] as const)
    document.addEventListener(type, unlockVoice, { capture: true, passive: true });

/** The device's text-to-speech, or null in browsers without one (some in-app browsers). */
function deviceVoice(): SpeechSynthesis | null {
  return typeof speechSynthesis === "undefined" ? null : speechSynthesis;
}

export function stopSpeaking() {
  speechGen++; // a reply still being synthesized won't start playing
  if (speakingNow) lastSpeechEnd = performance.now();
  speakingNow = false;
  current?.pause();
  current = null;
  stopMeter("voice");
  // Cancel only when something is queued: on Android, cancel() right before speak() can swallow
  // the new line, and Flamingo goes silent.
  const synth = deviceVoice();
  if (synth && (synth.speaking || synth.pending)) {
    synth.cancel();
    lastCancel = performance.now();
  }
}

/**
 * Speaks a reply. Resolves when it finishes. `metered` says whether the orb can follow the
 * real audio (Kokoro) or should use a synthetic pulse (browser voice).
 */
export async function speak(text: string | string[], useServer: boolean, onStart?: (metered: boolean) => void) {
  stopSpeaking();
  // Several lines: each is said whole, one after the other (a recorded line must match exactly).
  const lines = (Array.isArray(text) ? text : [text]).map(cleanForSpeech).filter(Boolean);
  if (!lines.length || micOpen) return;
  const gen = speechGen;
  micGen++;
  speakingNow = true;
  try {
    await speakNow(lines, useServer, gen, onStart);
  } finally {
    if (gen === speechGen) {
      speakingNow = false;
      lastSpeechEnd = performance.now();
    }
  }
}

/**
 * Speaks a reply while it's still being written: push each finished sentence as it arrives,
 * then end(). The first clip starts as soon as the first sentence is in, not when the whole reply
 * is done, and each next clip is made while the current one plays. Resolves (end) when all is said.
 */
export function speakLive(useServer: boolean, onStart?: (metered: boolean) => void) {
  stopSpeaking();
  const gen = speechGen;
  const queue: string[] = [];
  let closed = false;
  let wake = null as (() => void) | null;
  let first = true;
  async function* parts() {
    for (;;) {
      if (queue.length) yield queue.shift()!;
      else if (closed) return;
      else await new Promise<void>((r) => (wake = r));
    }
  }
  let done: Promise<void> | null = null;
  const start = () => {
    if (done || micOpen) return;
    micGen++;
    speakingNow = true;
    done = speakParts(parts(), useServer, gen, onStart).finally(() => {
      if (gen === speechGen) {
        speakingNow = false;
        lastSpeechEnd = performance.now();
      }
    });
  };
  return {
    push(text: string) {
      const clean = cleanForSpeech(text);
      if (!clean || gen !== speechGen) return;
      queue.push(...sentences(clean, first));
      first = false;
      start();
      wake?.();
    },
    end(): Promise<void> {
      closed = true;
      wake?.();
      return done ?? Promise.resolve();
    },
  };
}

/**
 * Clips for parts that arrive over time. Every part already in goes to the server in ONE streamed
 * request (the same warm server makes them one after another); parts that arrive later go in the
 * next request. Playback runs in order, as each clip is ready.
 */
async function speakParts(source: AsyncIterable<string>, useServer: boolean, gen: number, onStart?: (metered: boolean) => void) {
  const stopped = () => gen !== speechGen || micOpen;
  const sound: Sound = getSound();
  const halt = new AbortController();
  type Clip = { text: string; blob: Promise<Blob | null>; resolve: (b: Blob | null) => void };
  const ready: Clip[] = [];
  let requested = 0;
  let timer = 0;
  // The parts not yet asked for, in one request, right away (a moment's wait gathers the parts
  // that arrive together). Requests don't wait for each other: the server makes clips one at a
  // time anyway, so the next batch is made right after this one.
  const request = async () => {
    timer = 0;
    const batch = ready.slice(requested);
    requested = ready.length;
    if (!batch.length || stopped()) return;
    let i = 0;
    // Kokoro gets a second chance before the device voice takes over: a server that was asleep
    // (or just replaced by a new version) answers the next request, and the voice stays the same.
    for (let attempt = 0; serverOk && attempt < 2 && i < batch.length; attempt++)
      try {
        const rest = batch.slice(i).map((c) => c.text);
        for await (const b of serverClips(rest, sound, halt.signal)) batch[i++]!.resolve(b);
      } catch (err) {
        if (stopped()) break;
        if (attempt) {
          console.warn("Kokoro didn't answer in time; the device voice says the rest", err);
          serverOk = false;
        }
      }
    batch.slice(i).forEach((c) => c.resolve(null));
  };
  // The first request waits (up to 0.9 s) for the rest of the reply, usually complete by then:
  // one request keeps every clip on the same warm server, with no silence between sentences.
  const fetchMore = () => {
    if (!timer) timer = window.setTimeout(() => void request(), requested ? 120 : 900);
  };
  const flush = () => {
    if (!timer) return;
    clearTimeout(timer);
    void request();
  };
  let more = null as (() => void) | null;
  let finished = false;
  let serverOk = useServer && sound.quality === "natural";
  void (async () => {
    for await (const text of source) {
      if (stopped()) break;
      let resolve!: (b: Blob | null) => void;
      const blob = new Promise<Blob | null>((r) => (resolve = r));
      ready.push({ text, blob, resolve });
      more?.();
      void fetchMore();
    }
    finished = true;
    flush(); // the whole reply is in: ask for it now
    more?.();
  })();
  let spoken = 0;
  try {
    for (let i = 0; ; i++) {
      while (i >= ready.length && !finished) await new Promise<void>((r) => (more = r));
      if (i >= ready.length || stopped()) return;
      const { text, blob } = ready[i]!;
      const audio = await blob;
      if (stopped()) return;
      if (audio) await playBlob(audio, sound.volume, spoken ? undefined : onStart);
      else await speakDevice(text, sound, gen, spoken ? undefined : onStart);
      spoken++;
    }
  } finally {
    clearTimeout(timer);
    halt.abort();
    ready.forEach((c) => c.resolve(null)); // a stop: nothing waits on a clip that won't come
  }
}

/** One line in the device's own voice (when the server's can't answer). */
async function speakDevice(clean: string, sound: Sound, gen: number, onStart?: (metered: boolean) => void) {
  const synth = deviceVoice();
  if (!synth || typeof SpeechSynthesisUtterance === "undefined") return;
  const voice = await englishVoice(sound.voice.startsWith("b") ? "gb" : "us");
  const sinceCancel = performance.now() - lastCancel;
  if (sinceCancel < 200) await sleep(200 - sinceCancel); // let a cancel() settle (Android)
  if (gen !== speechGen || micOpen) return;
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = voice?.lang ?? (learning === "es" ? "es-MX" : "en-US");
  if (voice) u.voice = voice;
  u.rate = 0.97 * sound.speed;
  u.volume = sound.volume;
  await new Promise<void>((resolve) => {
    const limit = setTimeout(resolve, 4000 + (clean.length * 90) / sound.speed);
    const done = () => {
      clearTimeout(limit);
      resolve();
    };
    u.onstart = () => onStart?.(false);
    u.onend = done;
    u.onerror = done;
    synth.speak(u);
  });
}

/**
 * The nicest English voice this browser has. Browsers load their voice list asynchronously, and
 * an utterance spoken before it arrives uses the system default voice: on a Spanish computer
 * that's a Spanish voice reading English. So wait for the list (briefly), then rank the voices:
 * neural US voices first (Edge's "Online (Natural)", Chrome's Google voices, Apple's premium
 * ones), then any US voice, then any English voice.
 */
const chosenVoice = new Map<string, SpeechSynthesisVoice | null>();
async function spanishVoice(): Promise<SpeechSynthesisVoice | null> {
  if (chosenVoice.has("es")) return chosenVoice.get("es")!;
  const synth = deviceVoice();
  if (!synth) return null;
  let voices = synth.getVoices();
  if (!voices.length) {
    await new Promise<void>((resolve) => {
      synth.addEventListener("voiceschanged", () => resolve(), { once: true });
      setTimeout(resolve, 1500);
    });
    voices = synth.getVoices();
  }
  const rank = (v: SpeechSynthesisVoice) =>
    (/^es[-_](mx|us|419)/i.test(v.lang) ? 4 : 0) + (/natural|neural|premium|enhanced|google/i.test(v.name) ? 2 : 0);
  const best = voices.filter((v) => /^es([-_]|$)/i.test(v.lang)).sort((a, b) => rank(b) - rank(a))[0] ?? null;
  chosenVoice.set("es", best);
  return best;
}
async function englishVoice(accent: "us" | "gb"): Promise<SpeechSynthesisVoice | null> {
  // Learning Spanish: the fallback voice must be a Spanish one (Latin American first).
  if (learning === "es") return spanishVoice();
  if (chosenVoice.has(accent)) return chosenVoice.get(accent)!;
  const synth = deviceVoice();
  if (!synth) return null;
  let voices = synth.getVoices();
  if (!voices.length) {
    await new Promise<void>((resolve) => {
      const done = () => resolve();
      synth.addEventListener("voiceschanged", done, { once: true });
      setTimeout(done, 1500);
    });
    voices = synth.getVoices();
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
  const audio = getPlayer();
  current = audio;
  let metered = false;
  try {
    metered = meterAudio(audio, volume);
  } catch {
    audio.volume = volume; // metering is cosmetic: play it directly
  }
  const ended = new Promise<void>((r) => {
    // Only this clip's own events count: nothing left over from the one before ends it early.
    const mine = () => audio.src === url;
    audio.onended = () => mine() && r();
    audio.onpause = () => mine() && audio.paused && r();
    audio.onerror = () => mine() && r();
  });
  try {
    audio.src = url;
    await audio.play();
    onStart?.(metered);
    await ended;
  } finally {
    stopMeter("voice");
    URL.revokeObjectURL(url);
  }
}

/** Recent clips (replays, cheers, practice phrases come back instantly). */
const clips = new Map<string, Blob>();
const CLIP_LIMIT = 80;
const clipKey = (text: string, sound: Sound) => `${sound.voice}|${sound.speed}|${text}`;
function remember(key: string, blob: Blob) {
  clips.set(key, blob);
  if (clips.size > CLIP_LIMIT) clips.delete(clips.keys().next().value!);
}

/**
 * Lines recorded ahead of time with Kokoro (scripts/make-voice.mjs → public/voice): the practice
 * phrases and the lines that open a practice. They exist for the default voice at normal speed;
 * with another voice or speed the server makes the line, as always.
 */
function recordedUrl(text: string, sound: Sound) {
  if (sound.voice !== recorded.voice || sound.speed !== recorded.speed) return null;
  const file = (recorded.clips as Record<string, string>)[text];
  return file ? `/voice/${file}` : null;
}

const fetching = new Map<string, Promise<Blob | null>>();
function recordedClip(text: string, sound: Sound, signal?: AbortSignal): Promise<Blob | null> {
  const url = recordedUrl(text, sound);
  if (!url) return Promise.resolve(null);
  const key = clipKey(text, sound);
  let job = fetching.get(key);
  if (!job) {
    job = within(fetch(url), 5000, () => {})
      .then(async (res) => {
        if (!res.ok) return null;
        const blob = await res.blob();
        remember(key, blob);
        return blob;
      })
      .catch(() => null) // not there (an old page, no signal): the server makes it instead
      .finally(() => fetching.delete(key));
    fetching.set(key, job);
  }
  if (!signal) return job;
  // A stop doesn't cancel the download (the next play wants it): it just stops waiting for it.
  return Promise.race([job, new Promise<null>((r) => signal.addEventListener("abort", () => r(null), { once: true }))]);
}

/** Gets recorded lines ready before they're needed, so they play the instant they're asked for. */
export function preloadClips(lines: string[]) {
  const sound = getSound();
  if (sound.quality !== "natural") return;
  for (const line of lines.map(cleanForSpeech)) if (line && !clips.has(clipKey(line, sound))) void recordedClip(line, sound);
}

/** Waits for a promise, but not forever: a slow or cold server must never freeze the chat. */
function within<T>(promise: Promise<T>, ms: number, onTimeout: () => void): Promise<T> {
  let timer = 0;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => {
        onTimeout();
        reject(new Error(`The voice took more than ${ms / 1000} s`));
      }, ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * The reply's clips from the server's Kokoro, in order, as soon as each is made. Clips already
 * heard come from memory; the rest arrive in one streamed request (4-byte length + WAV each), so
 * the server makes the next clip while this one plays. Each clip may take at most `waitMs`.
 */
async function* serverClips(parts: string[], sound: Sound, signal: AbortSignal, waitMs = 12_000, firstMs = waitMs) {
  let i = 0;
  // Clips already here, and lines recorded ahead of time (a small file from the CDN: no waiting
  // for the server to make them).
  for (; i < parts.length; i++) {
    const clip = clips.get(clipKey(parts[i]!, sound)) ?? (await recordedClip(parts[i]!, sound, signal));
    if (!clip) break;
    yield clip;
  }
  if (i === parts.length) return;
  const rest = parts.slice(i);
  // The first clip gets less time: if the voice is that slow, the device's voice speaks instead.
  let wait = firstMs;
  const abort = new AbortController();
  signal.addEventListener("abort", () => abort.abort(), { once: true });
  const res = await within(
    fetch("/eve/v1/flamingo/tts-stream", {
      method: "POST",
      headers: { "content-type": "application/json" },
      // MP3: ~10x smaller than WAV, so it arrives fast on mobile data.
      body: JSON.stringify({ parts: rest, voice: sound.voice, speed: sound.speed, format: "mp3" }),
      signal: abort.signal,
    }),
    wait,
    () => abort.abort(),
  );
  if (!res.ok || !res.body) throw new Error(`The voice answered ${res.status}`);
  const reader = res.body.getReader();
  let buf = new Uint8Array(0);
  try {
    for (const text of rest) {
      for (;;) {
        if (buf.length >= 4) {
          const len = new DataView(buf.buffer, buf.byteOffset, 4).getUint32(0);
          if (buf.length >= 4 + len) {
            const bytes = buf.slice(4, 4 + len);
            // An older server answers WAV ("RIFF…"); this one MP3.
            const wav = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
            const blob = new Blob([bytes], { type: wav ? "audio/wav" : "audio/mpeg" });
            buf = buf.slice(4 + len);
            remember(clipKey(text, sound), blob);
            wait = waitMs;
            yield blob;
            break;
          }
        }
        const { value, done } = await within(reader.read(), wait, () => abort.abort());
        if (done) throw new Error("The voice stopped early");
        const joined = new Uint8Array(buf.length + value.length);
        joined.set(buf);
        joined.set(value, buf.length);
        buf = joined;
      }
    }
  } finally {
    abort.abort(); // stopped midway (or done): the server stops making clips nobody will hear
  }
}

/** How long the first clip of a reply may take before the device's voice speaks instead. */
const FIRST_CLIP_MS = 9_000; // the PC answers through Vercel in ~1 s, or 3-5 s after a quiet spell

/** Loads Kokoro on the server while the learner picks a topic. */
export function warmUpVoice() {
  if (getSound().quality === "natural") void fetch("/eve/v1/flamingo/tts-warm").catch(() => {});
}

async function speakNow(lines: string[], useServer: boolean, gen: number, onStart?: (metered: boolean) => void) {
  const stopped = () => gen !== speechGen || micOpen; // stopped (or the mic opened) meanwhile
  const sound: Sound = getSound();
  let clean = lines.join(" ");

  // 1. Kokoro on the server, clip by clip: the next clip is made while the current one plays.
  let spoken = 0;
  if (useServer && sound.quality === "natural") {
    // A recorded line (or one already heard) plays whole; anything else is made clip by clip.
    const parts = lines.flatMap((line) => (recordedUrl(line, sound) || clips.has(clipKey(line, sound)) ? [line] : sentences(line)));
    const halt = new AbortController();
    // Two tries (see speakParts): Kokoro stays the voice unless the server is really gone.
    for (let attempt = 0; attempt < 2; attempt++)
      try {
        for await (const blob of serverClips(parts.slice(spoken), sound, halt.signal, 12_000, spoken ? 12_000 : FIRST_CLIP_MS)) {
          if (stopped()) {
            halt.abort();
            return;
          }
          await playBlob(blob, sound.volume, spoken ? undefined : onStart);
          spoken++;
        }
        return;
      } catch (err) {
        if (stopped()) return;
        // Nothing heard yet and the voice is slow (busy or waking up): the device's voice answers
        // now instead of leaving the learner in silence. Kokoro is back on the next reply.
        if (!spoken) {
          console.warn("Kokoro was slow to start; the device voice says this reply", err);
          break;
        }
        if (attempt) console.warn("Kokoro didn't answer in time; the device voice says the rest", err);
      }
    clean = parts.slice(spoken).join(" ");
  }

  // 2. The device's own voice (some in-app browsers have none: then Flamingo stays silent).
  const synth = deviceVoice();
  if (!synth || typeof SpeechSynthesisUtterance === "undefined") return;
  const voice = await englishVoice(sound.voice.startsWith("b") ? "gb" : "us");
  const sinceCancel = performance.now() - lastCancel;
  if (sinceCancel < 200) await sleep(200 - sinceCancel); // let a cancel() settle (Android)
  if (gen !== speechGen || micOpen) return;
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = voice?.lang ?? (learning === "es" ? "es-MX" : "en-US");
  if (voice) u.voice = voice;
  u.rate = 0.97 * sound.speed;
  u.volume = sound.volume;
  await new Promise<void>((resolve) => {
    // Some phones never fire onend: a generous limit keeps a silent voice from freezing the chat.
    const limit = setTimeout(resolve, 4000 + (clean.length * 90) / sound.speed);
    const done = () => {
      clearTimeout(limit);
      resolve();
    };
    u.onstart = () => {
      if (!spoken) onStart?.(false);
    };
    u.onend = done;
    u.onerror = done;
    synth.speak(u);
  });
}
