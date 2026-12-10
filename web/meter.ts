/**
 * Live audio level (0..1) of whoever is speaking: the learner's microphone or Flamingo's voice.
 * Drives the pulsing orb. One shared AudioContext, created on the first user tap.
 */
let ctx: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let source: AudioNode | null = null;
/** Whose sound the meter is reading. Stopping one never unplugs the other. */
let metering: "mic" | "voice" | null = null;
let micStream: MediaStream | null = null;
const buffer = new Uint8Array(1024);

/** The shared AudioContext, or null where there's no Web Audio (older iPhones call it webkitAudioContext). */
export function audioContext(): AudioContext | null {
  if (!ctx) {
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const Ctor = w.AudioContext ?? w.webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.6;
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function attach(node: AudioNode, kind: "mic" | "voice") {
  source?.disconnect();
  source = node;
  metering = kind;
  node.connect(analyser!);
}

/** Meter a microphone stream (not played back). */
export function meterStream(stream: MediaStream) {
  const c = audioContext();
  if (c) attach(c.createMediaStreamSource(stream), "mic");
}

/** Meter the microphone without recording (for the browser speech engine). */
export async function meterMic() {
  micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  meterStream(micStream);
}

/** Meter and play an <audio> element (Flamingo's voice) at a volume from 0 to 1. */
export function meterAudio(audio: HTMLAudioElement, volume = 1) {
  const c = audioContext();
  if (!c) {
    audio.volume = volume; // no Web Audio: play it directly, without the meter
    return;
  }
  const node = c.createMediaElementSource(audio);
  // Volume through a gain node: once routed into Web Audio, the element's own volume can be
  // ignored. The meter reads before the gain, so the orb moves even when the voice is quiet.
  const gain = c.createGain();
  gain.gain.value = volume;
  node.connect(gain).connect(c.destination);
  attach(node, "voice");
}

/**
 * Stops metering the mic or Flamingo's voice: only its own. A clip that ends (or is stopped)
 * just as the mic opens must not unplug the mic's meter: hands-free would stop hearing you.
 */
export function stopMeter(kind: "mic" | "voice") {
  if (metering === kind) {
    source?.disconnect();
    source = null;
    metering = null;
  }
  if (kind === "mic") {
    micStream?.getTracks().forEach((t) => t.stop());
    micStream = null;
  }
}

/** Current loudness, roughly 0 (silence) to 1 (loud speech). */
export function level() {
  if (!analyser || !source) return 0;
  analyser.getByteTimeDomainData(buffer);
  let sum = 0;
  for (const v of buffer) {
    const x = (v - 128) / 128;
    sum += x * x;
  }
  return Math.min(1, Math.sqrt(sum / buffer.length) * 4);
}
