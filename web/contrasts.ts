/**
 * Contrastive feedback for Spanish speakers. When a word of the phrase came out as ANOTHER English
 * word ("ship" heard as "sheep"), the pair usually is one of the few sound contrasts Spanish
 * doesn't have. Naming that contrast ("its i is short") is feedback the learner can act on;
 * "wrong, try again" is not (docs/RESEARCH.md, "Pronunciation").
 *
 * Pure functions, unit-tested in tests/contrasts.test.ts. All tips are neutral Spanish, one line.
 */

export type ContrastId =
  | "i-ee" | "b-v" | "sh-ch" | "y-j" | "th" | "s-z" | "h" | "e-s" | "ed" | "vowel"
  // Spanish, for English speakers
  | "es-rr" | "es-ñ" | "es-ll" | "es-stress" | "es-vowel"
  // a tip from the listening model, when no sound rule explains the word
  | "heard";

export type Confusion = {
  /** Which contrast the pair shows. */
  id: ContrastId;
  target: string;
  heard: string;
  /** One line for the learner: what was heard and what to change. */
  tip: string;
};

const clean = (w: string) =>
  w
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z']/g, "");
/** Doubled letters made single: the literal ear writes "tre" for "tree". */
const squash = (w: string) => w.replace(/'/g, "").replace(/(.)\1+/g, "$1");

/** Pairs spelling rules can't find. Each entry: the word with the first sound, then its partner. */
const pairs = (list: string) =>
  new Map(
    list
      .trim()
      .split(/\s*,\s*/)
      .map((p) => p.split(" ") as [string, string])
      .flatMap(([a, b]) => [
        [`${a} ${b}`, 0],
        [`${b} ${a}`, 1],
      ]) as [string, number][],
  );

// short i first, long ee second
const I_EE = pairs(`ship sheep, sit seat, fit feet, hit heat, bit beat, it eat, live leave, fill feel, hill heel,
  hill he'll, will wheel, will we'll, still steal, still steel, chip cheap, slip sleep, lip leap, list least, rich reach,
  pitch peach, pick peak, pick peek, sick seek, did deed, grin green, bin bean, bin been, sin seen, sin scene, tin teen,
  his he's, this these, mill meal, pill peel, kill keel, dip deep, lid lead, knit neat, fist feast, mitt meet, mitt meat,
  shit sheet, bitch beach, piss piece, piss peace, is ease, its eats, itch each, win wean, tim team, six seeks, wick week,
  wick weak, risen reason, bid bead, hid heed, lick leak, ill eel, chick cheek, hip heap, sill seal, sim seem, gin jean`);
// b first, v second
const B_V = pairs(`berry very, bury very, boat vote, curb curve, robe rove, cupboard covered, ban van, best vest,
  bet vet, bat vat, bolt volt, bent vent, base vase, bowel vowel, bow vow, bile vile, boys voice, bane vein, bane vain,
  bail veil, buy vie, bee v, lobes loaves, dub dove, habit have it`);
// sh first, ch second
const SH_CH = pairs(`share chair, shoes choose, sheep cheap, sheet cheat, wish which, wish witch, wash watch,
  ship chip, shop chop, cash catch, dish ditch, mash match, shin chin, shore chore, she's cheese, shows chose,
  sherry cherry, shoe chew, shock chalk, crush crutch, mush much, hash hatch, bash batch, leash leech, marsh march`);
// y first, j second
const Y_J = pairs(`yet jet, yes jess, year jeer, yam jam, yoke joke, yellow jello, use juice, yale jail, you jew,
  yell gel, yolk joke, yacht jot, yard jarred, your jaw, yawn john, yo joe, yeah jay, years jeers, mayor major`);
// z sound first, s sound second
const Z_S = pairs(`zoo sue, zip sip, zeal seal, zinc sink, eyes ice, prize price, rise rice, lose loose, peas peace,
  peas piece, knees niece, plays place, buzz bus, raise race, phase face, advise advice, lies lice, his hiss,
  fuzz fuss, pays pace, spies spice, zone sewn, lazy lacy, days dace, bays base, maze mace, as ass, sees cease`);

// th first, what it came out as second: without voice (think), then with voice (they)
const TH = pairs(`thought taught, thought sought, thought fought, mouth mouse, path pass, math mass, both boat,
  worth worse, through true, thumb sum, thumb some, faith face, tenth tent, tenth tense, teeth tease, bath bass,
  youth use, three free, thirst first, thigh tie, thigh sigh, theme team, theme seem, thirty dirty, thread tread`);
const TH_VOICED = pairs(`they day, there dare, their dare, those dose, those doze, though dough, this dis, that dat,
  the de, the da, breathe breed, breathe breeze, other udder, then zen, clothe close, clothes close, with wid`);

const NSFW = new Set(["shit", "bitch", "piss", "ass"]);
/** Little grammar words the recognizer swaps on its own: no evidence about a vowel. */
const GRAMMAR = new Set("then than an on in at it is as us of off or are our and end".split(" "));
/** "u" spelled, but not the cup vowel. */
const OO = new Set("put push pull full bull bush".split(" "));

const vowel = (c?: string) => !!c && "aeiou".includes(c);

const cleanEs = (w: string) => w.toLowerCase().replace(/[^a-záéíóúüñ]/g, "");
const unaccent = (w: string) => w.replace(/[áéíóúü]/g, (c) => "aeiouu"["áéíóúü".indexOf(c)]!);
const RUDE_ES = new Set(["ano", "pene", "puta", "puto", "culo", "coño", "mierda"]);
const VOWEL_NAME: Record<string, string> = { a: "ah", e: "eh", i: "ee", o: "oh", u: "oo" };

/**
 * The same idea the other way round: an English speaker's Spanish. When the word came out as
 * another Spanish word, it is usually one of a few things English doesn't do: the rolled rr against
 * the tapped r, ñ, ll, where the stress falls, or a vowel that slid. Tips are in English.
 */
function confusionEs(targetWord: string, heardWord: string): Confusion | null {
  const t = cleanEs(targetWord);
  const h = cleanEs(heardWord);
  if (!t || !h || t === h) return null;
  const said = RUDE_ES.has(h) ? "another word" : `"${h}"`;
  const make = (id: ContrastId, how: string): Confusion => ({ id, target: t, heard: h, tip: `"${t}" sounded like ${said}: ${how}` });
  // Same letters, the stress somewhere else: hablo / habló, papa / papá, esta / está.
  if (unaccent(t) === unaccent(h))
    return make("es-stress", /[áéíóú]/.test(t) ? "the accent mark shows the strong syllable. Lean on it." : "no accent mark here: don't stress the last syllable.");
  const [a, b] = [unaccent(t), unaccent(h)];
  if (a.replace(/rr/g, "r") === b.replace(/rr/g, "r"))
    return make("es-rr", a.includes("rr") && !b.includes("rr") ? "roll the rr: a strong trill, like a purring cat." : "a single r is one quick tap of the tongue, not a trill.");
  if (a.replace(/ñ/g, "n") === b.replace(/ñ/g, "n"))
    return make("es-ñ", a.includes("ñ") ? 'ñ sounds like the "ny" in canyon.' : "a plain n here, not ñ.");
  if (a.replace(/ll/g, "l") === b.replace(/ll/g, "l"))
    return make("es-ll", a.includes("ll") ? 'll sounds like the y in "yes".' : "a single l here: the tongue touches behind the teeth.");
  // One vowel for another: Spanish vowels are short and pure, they never slide.
  if (a.length === b.length && a.length >= 3) {
    const at = [...a].findIndex((c, i) => c !== b[i]);
    const [x, y] = [a[at]!, b[at]!];
    if (a.slice(at + 1) === b.slice(at + 1) && "aeiou".includes(x) && "aeiou".includes(y))
      return make("es-vowel", `the vowel is a short, pure "${x}" (${VOWEL_NAME[x]}): don't let it slide.`);
  }
  return null;
}

/** What the phrase's word was confused with, when the pair is a known contrast; null otherwise. */
export function confusion(targetWord: string, heardWord: string, lang: "en" | "es" = "en"): Confusion | null {
  if (lang === "es") return confusionEs(targetWord, heardWord);
  const t = clean(targetWord);
  const h = clean(heardWord);
  if (!t || !h || t === h) return null;
  const a = squash(t);
  const b = squash(h);
  if (!a || !b || a === b) return null;
  const said = NSFW.has(h) ? "otra palabra" : `«${h}»`;
  const make = (id: ContrastId, how: string): Confusion => ({ id, target: t, heard: h, tip: `«${t}» sonó como ${said}: ${how}` });
  const listed = (map: Map<string, number>) => map.get(`${t} ${h}`) ?? map.get(`${a} ${b}`);

  // An "e" before s + consonant: Spanish has no words that start that way.
  if (/^s[ptkcmnlwq]/.test(a) && (b === `e${a}` || b === `a${a}`))
    return { id: "e-s", target: t, heard: h, tip: `«${t}» sonó con una «e» al principio: empieza directo con la «s».` };

  // The -ed ending left out.
  if (/ed$/.test(t) && t.length > 3 && [t.slice(0, -2), t.slice(0, -1), squash(t.slice(0, -2))].includes(h)) {
    const how = /[td]ed$/.test(t)
      ? "falta el final, que suena «id»."
      : /(p|k|ck|s|ss|x|sh|ch|f|gh)ed$/.test(t)
        ? "falta el final, una «t» pegada a la palabra."
        : "falta el final, una «d» pegada a la palabra.";
    return make("ed", how);
  }

  let side = listed(I_EE);
  if (side !== undefined) return make("i-ee", side === 0 ? "su i es corta y relajada." : "estira la i y sonríe un poco.");

  side = listed(B_V) ?? (a.replace(/v/g, "b") === b.replace(/v/g, "b") ? (t.includes("v") && !h.includes("v") ? 1 : 0) : undefined);
  if (side !== undefined)
    return make("b-v", side === 1 ? "para la v, dientes de arriba sobre el labio de abajo." : "para la b, junta los dos labios.");

  const ch = (w: string) => w.replace(/tch/g, "ch").replace(/sh/g, "ch");
  side = listed(SH_CH) ?? (ch(a) === ch(b) ? (a.includes("sh") ? 0 : 1) : undefined);
  if (side !== undefined)
    return make("sh-ch", side === 0 ? "la sh es aire continuo, «shhh», sin golpe de lengua." : "la ch empieza con un golpe de lengua.");

  side = listed(Y_J) ?? (/^[yj]/.test(a) && /^[yj]/.test(b) && a.slice(1) === b.slice(1) ? (a[0] === "y" ? 0 : 1) : undefined);
  if (side !== undefined)
    return make("y-j", side === 0 ? "la y es suave, como una «i» rápida." : "la j es como una «ch» con voz.");

  // th said as t, d, s, f or z.
  if (listed(TH) === 0) return make("th", "lengua entre los dientes y sopla aire.");
  if (listed(TH_VOICED) === 0) return make("th", "lengua entre los dientes, con voz.");
  if (a.includes("th") && !b.includes("th")) {
    for (const [other, voiced] of [["t", false], ["s", false], ["f", false], ["d", true], ["z", true]] as const)
      if (a.replace(/th/g, other) === b || a.replace(/th/g, other).replace(/e$/, "") === b.replace(/e$/, ""))
        return make("th", voiced ? "lengua entre los dientes, con voz." : "lengua entre los dientes y sopla aire.");
  }

  side = listed(Z_S) ?? (a.replace(/z/g, "s") === b.replace(/z/g, "s") ? (a.includes("z") ? 0 : 1) : undefined);
  if (side !== undefined)
    return make("s-z", side === 0 ? "ese sonido vibra, como un zumbido: «zzz»." : "la s es solo aire, sin vibrar.");

  // The h left out, or one too many.
  if (a === `h${b}`) return make("h", "empieza soplando aire suave.");
  if (b === `h${a}`) return make("h", "empieza directo con la vocal, sin aire antes.");

  // One short vowel for another: cat / cut / cot, bed / bad.
  if (a.length === b.length && a.length >= 3 && !a.endsWith("e") && !GRAMMAR.has(t) && !GRAMMAR.has(h) && !OO.has(t)) {
    const at = [...a].findIndex((c, i) => c !== b[i]);
    const rest = a.slice(0, at) + a.slice(at + 1) === b.slice(0, at) + b.slice(at + 1);
    const [x, y] = [a[at]!, b[at]!];
    const closed = at > 0 && !vowel(a[at - 1]) && !vowel(a[at + 1]) && at + 1 < a.length && a[at + 1] !== "r" && a[at - 1] !== "w";
    if (rest && closed && "aou".includes(x) && "aoue".includes(y) && !(x === "o" && y === "e"))
      return make(
        "vowel",
        x === "u" ? "su vocal es una «a» breve y relajada." : x === "a" ? "abre bien la boca, entre «a» y «e»." : "boca abierta y redonda.",
      );
    if (rest && closed && x === "e" && y === "a") return make("vowel", "es una «e» corta, sin abrir tanto la boca.");
  }
  return null;
}
