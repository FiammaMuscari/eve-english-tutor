import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, stat, unlink, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { dataDir } from "./store";

/**
 * Every clip Flamingo has already spoken, kept on disk: the same sentence with the same voice and
 * speed is never made twice, even after a restart (greetings, cheers, common corrections). Only
 * where the server has a real disk (self-hosted); on Vercel the in-memory cache in tts.ts is all.
 */
const LIMIT_BYTES = Number(process.env.FLAMINGO_VOICE_CACHE_MB ?? 500) * 1024 * 1024;

const enabled = () => !process.env.VERCEL && process.env.FLAMINGO_VOICE_CACHE !== "off";
const folder = () => path.join(dataDir(), "voice-cache");
const fileFor = (key: string) => path.join(folder(), `${createHash("sha256").update(key).digest("hex").slice(0, 32)}.wav`);

export const clipKey = (lang: string, voice: string, speed: number, text: string) => `${lang}|${voice}|${speed}|${text}`;

/** The saved clip, or null. Reading one marks it as recently used (it survives the trimming). */
export async function cachedClip(key: string): Promise<ArrayBuffer | null> {
  if (!enabled()) return null;
  const file = fileFor(key);
  const bytes = await readFile(file).catch(() => null);
  if (!bytes) return null;
  const now = new Date();
  utimes(file, now, now).catch(() => {});
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

let writes = 0;

/** Saves a clip; every 50 saves, drops the least recently used ones beyond the size limit. */
export async function saveClip(key: string, wav: ArrayBuffer): Promise<void> {
  if (!enabled()) return;
  try {
    await mkdir(folder(), { recursive: true });
    await writeFile(fileFor(key), new Uint8Array(wav));
    if (++writes % 50 === 0) await trim();
  } catch (err) {
    console.warn("[flamingo] voice cache write failed", err);
  }
}

export async function trim(limit = LIMIT_BYTES): Promise<void> {
  const names = await readdir(folder()).catch(() => [] as string[]);
  const files = await Promise.all(
    names.map(async (name) => {
      const full = path.join(folder(), name);
      const s = await stat(full).catch(() => null);
      return s ? { full, size: s.size, used: s.mtimeMs } : null;
    }),
  );
  const list = files.filter((f): f is NonNullable<typeof f> => f !== null).sort((a, b) => b.used - a.used);
  let total = 0;
  for (const f of list) {
    total += f.size;
    if (total > limit) await unlink(f.full).catch(() => {});
  }
}
