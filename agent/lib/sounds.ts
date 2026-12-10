/**
 * Instant, reliable pronunciation tips for the English sounds that are hardest for Spanish
 * speakers, picked from the word's spelling. Small models get phonetics wrong, so these rules
 * come first; the model is only a fallback for words no rule covers.
 *
 * A word gets at most two tips, and the ones that matter most for being understood come first
 * (docs/RESEARCH.md, "Pronunciation"): the goal is intelligibility, not a native accent. A vowel
 * that turns one word into another ("ship" / "sheep"), a b for a v, or an extra syllable
 * ("eschool", "work-ed") confuse listeners far more than a "t" for a "th", which they hear as
 * an accent and understand anyway. So th comes late in the list, not first.
 */

const VOICED_TH = new Set(
  "the this that these those they them their theirs there then than though thus with without within mother father brother other another weather whether together either neither rather breathe clothes smooth".split(
    " ",
  ),
);
const SILENT_H = new Set("hour hours honest honestly honor honour heir".split(" "));
/** Spelled with a short u, said with the "oo" of "book". */
const OO = new Set("put push pull full bull bush sugar butcher cushion pudding".split(" "));

export function soundTips(raw: string): string[] {
  const w = raw.toLowerCase().replace(/[^a-z'-]/g, "");
  /** [how much it matters for being understood (1 = most), tip] */
  const found: [number, string][] = [];
  const tip = (rank: number, text: string) => found.push([rank, text]);

  // 1. Vowels that change the word.
  if (/^[^aeiou]*i[^aeiouy]+$/.test(w))
    tip(1, "i corta: más breve y relajada que la «i» española, casi entre «i» y «e» (ship, no «shiip»).");
  if (/(ee|ea)/.test(w) && !/ea[rd]$/.test(w)) tip(1, "ee/ea larga: estira la «i» y sonríe un poco: sheep = «shiiip».");
  if (/^[^aeiou]+u[^aeiouyrw]+$/.test(w) && !OO.has(w))
    tip(1, "u corta: suena como una «a» breve y relajada, con la boca casi cerrada: cup ≈ «cap».");
  // 2. Consonants that change the word, and extra syllables.
  if (w.includes("v")) tip(2, "v: apoya los dientes de arriba sobre el labio de abajo y deja vibrar. No es «b».");
  if (/^s[ptkcmnlwq]/.test(w)) tip(2, "Empieza directo con la «s», sin una «e» antes: «s-chool», no «eschool».");
  if (/ed$/.test(w) && w.length > 3) {
    if (/[td]ed$/.test(w)) tip(2, "-ed después de t o d suena «id»: wanted = «uánt-id».");
    else if (/(p|k|ck|s|ss|x|sh|ch|f|gh)ed$/.test(w))
      tip(2, "-ed aquí suena como una «t» y no agrega sílaba: worked = «uorkt».");
    else tip(2, "-ed aquí suena como una «d» y no agrega sílaba: played = «pleid».");
  }
  // 3. Sounds Spanish merges with a neighbor.
  if (w.includes("z")) tip(3, "z: es una «s» que vibra, como el zumbido de una abeja: «zzz».");
  if (/j|dg|^g[ei]/.test(w)) tip(3, "j: como una «ch» pero con voz: job ≈ «dyob».");
  if (/^y[aeiou]/.test(w)) tip(3, "y al inicio: suave, como una «i» rápida: yes ≈ «iés». No es la «j» inglesa.");
  if (w.includes("sh")) tip(3, "sh: labios hacia afuera, como cuando pides silencio: «shhh».");
  // 4. Sounds that carry an accent but rarely change the word.
  if (/^h/.test(w) && !SILENT_H.has(w))
    tip(4, "h: es solo aire suave, como cuando empañas un vidrio. No es la «j» española.");
  if (/^wh?[aeiou]/.test(w) && !w.startsWith("who"))
    tip(4, "w: redondea los labios como para decir «u» y ábrelos rápido: water ≈ «uó-ter».");
  if (w.includes("th"))
    tip(
      5,
      VOICED_TH.has(w)
        ? "th suave: pon la punta de la lengua entre los dientes y deja vibrar la voz, como una «d» muy suave."
        : "th: saca la punta de la lengua entre los dientes y sopla aire, sin voz. No es «t» ni «s».",
    );
  const tips = found.sort((a, b) => a[0] - b[0]).map(([, text]) => text);
  if (/r/.test(w) && tips.length < 2)
    tips.push("r inglesa: la lengua no toca el paladar ni vibra; curva la punta un poco hacia atrás.");
  return tips.slice(0, 2);
}
