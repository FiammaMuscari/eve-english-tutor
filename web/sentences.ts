/**
 * Splits a reply into the clips Flamingo's voice is made in. The server makes speech at about
 * the pace it's spoken, so the next clip is made while the current one plays:
 * - the first clip decides how long the learner waits, so a long first sentence is cut at its
 *   first comma;
 * - a very long later sentence is cut at a comma near its middle, so no clip makes the learner
 *   wait between sentences;
 * - tiny bits ("Nice!") are glued to the next sentence: fewer gaps between clips.
 */
export function sentences(text: string, cutFirst = true) {
  const parts = text.match(/[^.!?…]+[.!?…]+["”')\]]*|[^.!?…]+$/g) ?? [text];
  const out: string[] = [];
  for (const raw of parts) {
    const s = raw.trim();
    if (!s) continue;
    if (out.length && out[out.length - 1]!.length < 12) out[out.length - 1] += ` ${s}`;
    else out.push(s);
  }
  const first = out[0];
  // A first clip of a few words starts the voice sooner ("Oh nice, a dog!" → "Oh nice," first).
  const cut = cutFirst && first && first.length > 30 ? /^(.{8,45}?[,;:])\s+(.+)$/s.exec(first) : null;
  if (cut) out.splice(0, 1, cut[1]!, cut[2]!);
  for (let i = 1; i < out.length; i++) {
    const s = out[i]!;
    if (s.length <= 90) continue;
    // The comma closest to the middle, with at least 20 characters on each side.
    let best = -1;
    for (const m of s.matchAll(/[,;:]\s/g))
      if (m.index >= 20 && s.length - m.index >= 20 && (best < 0 || Math.abs(m.index - s.length / 2) < Math.abs(best - s.length / 2)))
        best = m.index;
    if (best > 0) out.splice(i, 1, s.slice(0, best + 1), s.slice(best + 2).trim());
  }
  return out;
}
