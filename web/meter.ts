/**
 * Live audio level (0..1) of whoever is speaking: the learner's microphone or Flamingo's voice.
 * Drives the pulsing orb. One shared AudioContext, created on the first user tap.
 */
let ctx: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let source: AudioNode | null = null;
let micStream: MediaStream | null = null;
const buffer = new Uint8Array(1024);

export function audioContext() {
  if (!ctx) {
    ctx = new AudioContext();
    analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.6;
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function attach(node: AudioNode) {
  source?.disconnect();
  source = node;
  node.connect(analyser!);
}

/** Meter a microphone stream (not played back). */
export function meterStream(stream: MediaStream) {
  const c = audioContext();
  attach(c.createMediaStreamSource(stream));
}

/** Meter the microphone without recording (for the browser speech engine). */
export async function meterMic() {
  micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  meterStream(micStream);
}

/** Meter and play an <audio> element (Flamingo's voice) at a volume from 0 to 1. */
export function meterAudio(audio: HTMLAudioElement, volume = 1) {
  const c = audioContext();
  const node = c.createMediaElementSource(audio);
  // Volume through a gain node: once routed into Web Audio, the element's own volume can be
  // ignored. The meter reads before the gain, so the orb moves even when the voice is quiet.
  const gain = c.createGain();
  gain.gain.value = volume;
  node.connect(gain).connect(c.destination);
  attach(node);
}

export function stopMeter() {
  source?.disconnect();
  source = null;
  micStream?.getTracks().forEach((t) => t.stop());
  micStream = null;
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
