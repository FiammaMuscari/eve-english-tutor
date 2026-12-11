/**
 * Spanish text → the sounds Kokoro reads (IPA, the way espeak writes them), for Flamingo's
 * Spanish voice. kokoro-js can only do this for English, and its phonemizer ships English data
 * only. Spanish is spelled almost the way it sounds, so a few rules do it: which letters make
 * which sound, and where the stress falls. Neutral Latin American: c/z = s, ll = y.
 *
 * Pure and unit-tested (tests/spanish-sounds.test.ts).
 */

const VOWELS = "aeiouáéíóúü";
const STRONG = "aeoáéó";
const PLAIN: Record<string, string> = { á: "a", é: "e", í: "i", ó: "o", ú: "u" };
/** Little words said without stress, glued to the next one. */
const UNSTRESSED = new Set(
  "el la los las un una unos unas de del al a en y e o u que con por para sin mi tu su mis tus sus me te se lo le les nos si pero como cuando donde porque".split(" "),
);
const NUMBERS = "cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte".split(" ");

const isVowel = (c?: string) => !!c && VOWELS.includes(c);

/** Index (in the word) of the vowel that carries the stress, or -1 for an unstressed little word. */
export function stressedVowel(word: string): number {
  const marked = [...word].findIndex((c) => "áéíóú".includes(c));
  if (marked >= 0) return marked;
  if (UNSTRESSED.has(word)) return -1;
  // One nucleus per syllable: a strong vowel, or the last weak one of a group of weak ones.
  const nuclei: number[] = [];
  for (let i = 0; i < word.length; i++) {
    if (!isVowel(word[i])) continue;
    let j = i;
    while (isVowel(word[j + 1])) j++;
    const group = word.slice(i, j + 1);
    const strong = [...group].map((c, k) => (STRONG.includes(c) ? i + k : -1)).filter((k) => k >= 0);
    if (strong.length) nuclei.push(...strong);
    else nuclei.push(j);
    i = j;
  }
  if (!nuclei.length) return -1;
  const last = word.at(-1)!;
  const penultimate = isVowel(last) || last === "n" || last === "s";
  return nuclei.length === 1 ? nuclei[0]! : penultimate ? nuclei.at(-2)! : nuclei.at(-1)!;
}

/** One Spanish word as IPA, with ˈ right before its stressed vowel. */
export function wordSounds(raw: string): string {
  const word = raw.toLowerCase().replace(/[^a-záéíóúüñ]/g, "");
  if (!word) return "";
  const stress = stressedVowel(word);
  let out = "";
  for (let i = 0; i < word.length; i++) {
    const c = word[i]!;
    const next = word[i + 1];
    const prev = word[i - 1];
    const soft = next === "e" || next === "i" || next === "é" || next === "í";
    const mark = i === stress ? "ˈ" : "";
    if (isVowel(c)) {
      const plain = PLAIN[c] ?? c;
      // i and u gliding into the next vowel: "bien" = bjen, "bueno" = bweno.
      if ((c === "i" || c === "u" || c === "ü") && isVowel(next) && i !== stress) out += c === "i" ? "j" : "w";
      // "hoy", "muy": the final y is written below; here plain vowels.
      else out += mark + (plain === "ü" ? "u" : plain);
      continue;
    }
    switch (c) {
      case "h":
        break;
      case "c":
        if (next === "h") {
          out += "ʧ";
          i++;
        } else out += soft ? "s" : "k";
        break;
      case "q":
        out += "k";
        if (next === "u") i++;
        break;
      case "g":
        if (soft) out += "x";
        else if (next === "u" && /[eiéí]/.test(word[i + 2] ?? "")) {
          out += "ɡ";
          i++;
        } else out += isVowel(prev) && isVowel(next) ? "ɣ" : "ɡ";
        break;
      case "j":
        out += "x";
        break;
      case "l":
        if (next === "l") {
          out += "ʝ";
          i++;
        } else out += "l";
        break;
      case "ñ":
        out += "ɲ";
        break;
      case "r":
        if (next === "r") {
          out += "r";
          i++;
        } else out += i === 0 || "nls".includes(prev ?? "") ? "r" : "ɾ";
        break;
      case "v":
      case "b":
        out += isVowel(prev) && isVowel(next) ? "β" : "b";
        break;
      case "d":
        out += isVowel(prev) && (isVowel(next) || next === undefined) ? "ð" : "d";
        break;
      case "x":
        out += "ks";
        break;
      case "z":
        out += "s";
        break;
      case "y":
        // "y" alone and at the end of a word ("hoy", "muy") is the vowel i; elsewhere a consonant.
        out += word.length === 1 || (next === undefined && isVowel(prev)) ? "i" : "ʝ";
        break;
      default:
        out += c; // f k l m n p s t w
    }
  }
  return out;
}

/** A whole line: words as sounds, the punctuation that makes pauses kept, digits said as words. */
export function spanishSounds(text: string): string {
  return text
    .replace(/\d+/g, (n) => NUMBERS[Number(n)] ?? "")
    .replace(/[¿¡«»"“”()]/g, " ")
    .replace(/[…—–]/g, ",")
    .split(/(\s+|[.,!?;:])/)
    .map((part) => (/^[.,!?;:]$/.test(part) ? part : /^\s*$/.test(part) ? " " : wordSounds(part)))
    .join("")
    .replace(/\s+([.,!?;:])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}
