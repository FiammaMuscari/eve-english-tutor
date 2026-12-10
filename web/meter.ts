/**
 * Live audio level (0..1) of whoever is speaking: the learner's microphone or Flamingo's voice.
 * Drives the pulsing orb. One shared AudioContext, created on the first user tap.
 */
import { isIOS } from "./device";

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
  // "interrupted" on iPhone (a call, the mic, another app): try to get it running again.
  if (ctx.state !== "running") void ctx.resume().catch(() => {});
  return ctx;
}

function attach(node: AudioNode, kind: "mic" | "voice") {
  if (source && metering === "voice") source.disconnect(analyser!);
  else source?.disconnect();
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

/** An <audio> element can be wired into Web Audio only once: its node and volume knob are kept. */
const wired = new WeakMap<HTMLAudioElement, { node: MediaElementAudioSourceNode; gain: GainNode }>();

/**
 * Meter and play an <audio> element (Flamingo's voice) at a volume from 0 to 1. Returns whether
 * the meter follows it. On iPhone and iPad the element plays directly instead: there, sound that
 * goes through Web Audio is silenced by the mute switch and by a context the system suspended
 * (after the mic, a call, coming back to the app), and Flamingo "spoke" with no sound.
 */
export function meterAudio(audio: HTMLAudioElement, volume = 1): boolean {
  const c = isIOS ? null : audioContext();
  if (!c) {
    audio.volume = volume; // play it directly, without the meter
    return false;
  }
  let wire = wired.get(audio);
  if (!wire) {
    const node = c.createMediaElementSource(audio);
    // Volume through a gain node: once routed into Web Audio, the element's own volume can be
    // ignored. The meter reads before the gain, so the orb moves even when the voice is quiet.
    const gain = c.createGain();
    node.connect(gain).connect(c.destination);
    wired.set(audio, (wire = { node, gain }));
  }
  wire.gain.gain.value = volume;
  if (source !== wire.node) {
    // Only the analyser's tap is unplugged: the element stays connected to the speakers.
    if (source && metering === "mic") source.disconnect();
    else if (source) source.disconnect(analyser!);
    source = wire.node;
    metering = "voice";
    wire.node.connect(analyser!);
  }
  return true;
}

/**
 * Stops metering the mic or Flamingo's voice: only its own. A clip that ends (or is stopped)
 * just as the mic opens must not unplug the mic's meter: hands-free would stop hearing you.
 */
export function stopMeter(kind: "mic" | "voice") {
  if (metering === kind) {
    // The voice's node stays wired to the speakers (it's reused for every clip): only the
    // analyser lets go of it.
    if (kind === "voice") source?.disconnect(analyser!);
    else source?.disconnect();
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
