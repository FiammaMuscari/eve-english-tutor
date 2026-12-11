/**
 * Sound settings (Ajustes → Sonido), saved in this browser. voice.ts reads them on every line
 * Flamingo says, so a change applies to the next sentence without reloading anything.
 */
import { useSyncExternalStore } from "react";
import { tr } from "./i18n";

/** Kokoro voices offered in the app (all ship with the model, local server and browser alike). */
export const VOICES = [
  { id: "af_heart", label: "Heart · mujer, EE. UU." },
  { id: "af_bella", label: "Bella · mujer, EE. UU." },
  { id: "am_michael", label: "Michael · hombre, EE. UU." },
  { id: "bf_emma", label: "Emma · mujer, Reino Unido" },
  { id: "bm_george", label: "George · hombre, Reino Unido" },
] as const;
export type VoiceId = (typeof VOICES)[number]["id"];

export const SPEEDS = [
  { value: 0.8, label: tr("Lenta") },
  { value: 0.9, label: tr("Pausada") },
  { value: 1, label: tr("Normal") },
  { value: 1.15, label: tr("Rápida") },
] as const;

export type Sound = {
  /** "natural": Kokoro (studio-like voice; in the browser it downloads ~90 MB once).
   *  "fast": the device's own voice: starts instantly, sounds more robotic. */
  quality: "natural" | "fast";
  voice: VoiceId;
  speed: number;
  /** 0..1 */
  volume: number;
};

export const DEFAULT_SOUND: Sound = { quality: "natural", voice: "af_heart", speed: 1, volume: 1 };
const KEY = "flamingo.sound";
const listeners = new Set<() => void>();

/** Keeps only valid values, so an old or hand-edited entry can't break speech. */
export function parseSound(raw: unknown): Sound {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof Sound, unknown>>;
  const num = (v: unknown, min: number, max: number, fallback: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
  return {
    quality: s.quality === "fast" ? "fast" : "natural",
    voice: VOICES.some((v) => v.id === s.voice) ? (s.voice as VoiceId) : DEFAULT_SOUND.voice,
    speed: num(s.speed, 0.5, 1.5, DEFAULT_SOUND.speed),
    volume: num(s.volume, 0, 1, DEFAULT_SOUND.volume),
  };
}

let cached: Sound | null = null;
export function getSound(): Sound {
  if (cached) return cached;
  try {
    cached = parseSound(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    cached = { ...DEFAULT_SOUND };
  }
  return cached;
}

export function setSound(patch: Partial<Sound>) {
  cached = parseSound({ ...getSound(), ...patch });
  try {
    localStorage.setItem(KEY, JSON.stringify(cached));
  } catch {
    /* private mode: keep it for this visit */
  }
  for (const l of listeners) l();
}

export function onSound(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export const useSound = () => useSyncExternalStore(onSound, getSound, getSound);
