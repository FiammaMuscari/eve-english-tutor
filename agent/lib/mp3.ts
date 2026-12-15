/**
 * Flamingo's voice as MP3 instead of WAV: a 5-second reply goes from ~240 KB to ~25 KB, so it
 * reaches a phone on mobile data fast and costs the servers almost no bandwidth. MP3 plays on
 * every browser (iPhone included). Pure JavaScript encoder: ~50 ms of work per reply.
 */

/** Mono samples (-1..1) and rate of a PCM WAV (16-bit or 32-bit float), or null if it isn't one. */
export function readWav(wav: ArrayBuffer): { samples: Int16Array; rate: number } | null {
  const view = new DataView(wav);
  const text = (at: number) => String.fromCharCode(...new Uint8Array(wav, at, 4));
  if (wav.byteLength < 44 || text(0) !== "RIFF" || text(8) !== "WAVE") return null;
  let format = 0;
  let channels = 1;
  let rate = 0;
  let bits = 16;
  for (let at = 12; at + 8 <= wav.byteLength; ) {
    const id = text(at);
    const size = view.getUint32(at + 4, true);
    const body = at + 8;
    if (id === "fmt ") {
      format = view.getUint16(body, true);
      channels = view.getUint16(body + 2, true);
      rate = view.getUint32(body + 4, true);
      bits = view.getUint16(body + 14, true);
    } else if (id === "data") {
      const end = Math.min(wav.byteLength, body + size);
      const frame = (bits / 8) * channels;
      const count = Math.floor((end - body) / frame);
      const samples = new Int16Array(count);
      for (let i = 0; i < count; i++) {
        const p = body + i * frame; // first channel only: Flamingo's voice is mono
        if (format === 1 && bits === 16) samples[i] = view.getInt16(p, true);
        else if (format === 3 && bits === 32) {
          const s = Math.max(-1, Math.min(1, view.getFloat32(p, true)));
          samples[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
        } else return null;
      }
      return rate ? { samples, rate } : null;
    }
    at = body + size + (size % 2);
  }
  return null;
}

/** A WAV clip as MP3 (40 kbps mono). The WAV itself when it can't be read. */
export async function wavToMp3(wav: ArrayBuffer, kbps = 40): Promise<ArrayBuffer> {
  const pcm = readWav(wav);
  if (!pcm) return wav;
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const encoder = new Mp3Encoder(1, pcm.rate, kbps);
  const parts: Uint8Array[] = [];
  const BLOCK = 1152 * 8;
  for (let i = 0; i < pcm.samples.length; i += BLOCK) {
    const chunk = encoder.encodeBuffer(pcm.samples.subarray(i, i + BLOCK));
    if (chunk.length) parts.push(new Uint8Array(chunk));
  }
  const tail = encoder.flush();
  if (tail.length) parts.push(new Uint8Array(tail));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out.buffer;
}

/** "audio/wav" or "audio/mpeg", from the clip's first bytes. */
export const audioType = (clip: ArrayBuffer) => (String.fromCharCode(...new Uint8Array(clip, 0, Math.min(4, clip.byteLength))) === "RIFF" ? "audio/wav" : "audio/mpeg");
