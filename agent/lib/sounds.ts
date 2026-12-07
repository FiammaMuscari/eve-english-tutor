/**
 * Instant, reliable pronunciation tips for the English sounds that are hardest for Spanish
 * speakers, picked from the word's spelling. Small models get phonetics wrong, so these rules
 * come first; the model is only a fallback for words no rule covers.
 */

const VOICED_TH = new Set(
  "the this that these those they them their theirs there then than though thus with without within mother father brother other another weather whether together either neither rather breathe clothes smooth".split(
    " ",
  ),
);
const SILENT_H = new Set("hour hours honest honestly honor honour heir".split(" "));

export function soundTips(raw: string): string[] {
  const w = raw.toLowerCase().replace(/[^a-z'-]/g, "");
  const tips: string[] = [];
  if (w.includes("th"))
    tips.push(
      VOICED_TH.has(w)
        ? "th suave: pon la punta de la lengua entre los dientes y deja vibrar la voz, como una «d» muy suave."
        : "th: saca la punta de la lengua entre los dientes y sopla aire, sin voz. No es «t» ni «s».",
    );
  if (w.includes("v")) tips.push("v: apoya los dientes de arriba sobre el labio de abajo y deja vibrar. No es «b».");
  if (/^s[ptkcmnlwq]/.test(w)) tips.push("Empieza directo con la «s», sin una «e» antes: «s-chool», no «eschool».");
  if (/^h/.test(w) && !SILENT_H.has(w))
    tips.push("h: es solo aire suave, como cuando empañas un vidrio. No es la «j» española.");
  if (/ed$/.test(w) && w.length > 3) {
    if (/[td]ed$/.test(w)) tips.push("-ed después de t o d suena «id»: wanted = «uánt-id».");
    else if (/(p|k|ck|s|ss|x|sh|ch|f|gh)ed$/.test(w))
      tips.push("-ed aquí suena como una «t» y no agrega sílaba: worked = «uorkt».");
    else tips.push("-ed aquí suena como una «d» y no agrega sílaba: played = «pleid».");
  }
  if (/^wh?[aeiou]/.test(w) && !w.startsWith("who"))
    tips.push("w: redondea los labios como para decir «u» y ábrelos rápido: water ≈ «uó-ter».");
  if (w.includes("sh")) tips.push("sh: labios hacia afuera, como cuando pides silencio: «shhh».");
  if (/j|dg|^g[ei]/.test(w)) tips.push("j: como una «ch» pero con voz: job ≈ «dyob».");
  if (w.includes("z")) tips.push("z: es una «s» que vibra, como el zumbido de una abeja: «zzz».");
  if (/^[^aeiou]*i[^aeiouy]+$/.test(w))
    tips.push("i corta: más breve y relajada que la «i» española, casi entre «i» y «e» (ship, no «shiip»).");
  if (/(ee|ea)/.test(w) && !/ea[rd]$/.test(w)) tips.push("ee/ea larga: estira la «i» y sonríe un poco: sheep = «shiiip».");
  if (/r/.test(w) && tips.length < 2)
    tips.push("r inglesa: la lengua no toca el paladar ni vibra; curva la punta un poco hacia atrás.");
  return tips.slice(0, 2);
}
