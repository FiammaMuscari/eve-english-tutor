import { confusion, type Confusion } from "./contrasts";
import type { Heard, WordScore } from "./voice";

/**
 * Pronunciation practice scoring. Pure functions (no DOM, no audio), so they are unit-tested in
 * tests/practice.test.ts.
 */

/** A word reduced to its letters, for comparing what was said with what was expected. */
export const norm = (w: string) =>
  w
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^\p{L}'-]/gu, "");

/** Color of a word by how sure speech recognition was about it. */
export const grade = (p: number) => (p >= 0.8 ? "good" : p >= 0.55 ? "ok" : "bad");

/** Practice: say at least 70% of the phrase well and you move on; below that, repeat it. */
export const PASS = 0.7;

/** How a spoken attempt matched the target phrase: per target word, its score or null if missed. */
export type Attempt = {
  target: string;
  marks: (number | null)[];
  score: number;
  /** What the literal ear spelled out, to show next to the phrase. */
  heard?: string;
  /** Words that came out as another word through a sound Spanish doesn't have ("ship" → "sheep"). */
  confusions?: (Confusion & { index: number })[];
};

/** A target word (by index) and the word heard in its place. */
type Swap = [index: number, heard: string];

/**
 * English words as a Spanish speaker's ear and mouth blur them: the sounds Spanish doesn't keep
 * apart become one (v/b, th/t/d, z/s, sh/ch, j/y, short and long vowels, a dropped h or final -ed).
 * Two words with the same key, or nearly, are the "same word said with an accent": practice
 * counts them (in amber, with the tip), instead of failing the whole phrase.
 */
export function accentKey(word: string) {
  let w = norm(word).replace(/['-]/g, "");
  if (!w) return "";
  w = w
    .replace(/(?<=[a-z]{2})ed$/, "") // worked → work
    .replace(/(?<=[a-z]{3})(es|s)$/, "") // a final s is often lost or added
    .replace(/ph/g, "f")
    .replace(/gh/g, "")
    .replace(/sh|tch|ch/g, "C")
    .replace(/ck|q/g, "k")
    .replace(/c(?=[eiy])/g, "s")
    .replace(/c/g, "k")
    .replace(/x/g, "ks")
    .replace(/th|dh/g, "t")
    .replace(/d/g, "t")
    .replace(/^wh/, "w")
    .replace(/^h/, "")
    .replace(/v/g, "b")
    .replace(/z/g, "s")
    .replace(/[jy](?=[aeiou])/g, "y")
    .replace(/e$/, "")
    .replace(/[aeiouy]+/g, "V")
    .replace(/(.)\1+/g, "$1");
  return w;
}

/** Said with an accent but recognizably the target word (see accentKey). */
export function soundsClose(target: string, heard: string) {
  const a = accentKey(target);
  const b = accentKey(heard);
  if (!a || !b) return false;
  if (a === b) return true;
  // One sound off in a longer word ("tink" for "think", "depens" for "depends").
  return Math.max(a.length, b.length) >= 4 && distance(a, b) <= 1;
}

/** The mark for a word said with an accent: amber, so the phrase can pass and the tip still shows. */
const ACCENT_MARK = 0.65;

/** The language being practiced, for the comparison in progress (compare sets it). */
let practicing: "en" | "es" = "en";
/**
 * Spanish: accent marks don't count when matching. A stress said right is easy for a listener to
 * write without its mark ("habló" as "hablo", measured with the app's own voice), and a learner
 * must never be marked wrong for what they said right. The stress tip still exists for direct use.
 */
const unaccented = (w: string) => w.replace(/[áéíóú]/g, (c) => "aeiou"["áéíóú".indexOf(c)]!);

const confusionsOf = (t: string[], swaps: Swap[]) => {
  const found = swaps.flatMap(([index, heard]) => {
    const c = confusion(t[index]!, heard, practicing);
    return c ? [{ ...c, index }] : [];
  });
  return found.length ? found : undefined;
};

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const ORDINAL: Record<string, string> = { one: "first", two: "second", three: "third", five: "fifth", eight: "eighth", nine: "ninth", twelve: "twelfth" };

/** 0–9999 in words, the way it's said: 21 → "twenty one", 1990 → "nineteen ninety". */
function numberWords(n: number): string[] {
  if (n < 20) return [ONES[n]!];
  if (n < 100) return n % 10 ? [TENS[Math.floor(n / 10)]!, ONES[n % 10]!] : [TENS[n / 10]!];
  if (n < 1000) return [ONES[Math.floor(n / 100)]!, "hundred", ...(n % 100 ? numberWords(n % 100) : [])];
  if (n >= 1100 && n < 2000 && n % 100) return [...numberWords(Math.floor(n / 100)), ...numberWords(n % 100)];
  return [...numberWords(Math.floor(n / 1000)), "thousand", ...(n % 1000 ? numberWords(n % 1000) : [])];
}

function ordinalWords(n: number): string[] {
  const w = numberWords(n);
  const last = w.pop()!;
  const ord = ORDINAL[last] ?? (last.endsWith("y") ? `${last.slice(0, -1)}ieth` : `${last}th`);
  return [...w, ord];
}

/**
 * Speech recognition writes what you say as digits ("three o'clock" → "3:00", "ten percent" →
 * "10%"); the phrase on screen spells them out. Turn digits back into the spoken words so saying
 * it right is never marked wrong.
 */
export function spellOut(word: string): string[] {
  const w = word.toLowerCase().replace(/[.,!?;:]+$/, "");
  if (!/\d/.test(w)) return [word];
  let m = /^(\d{1,2}):(\d{2})(am|pm|a\.m\.|p\.m\.)?$/.exec(w);
  if (m) {
    const [h, min] = [Number(m[1]), Number(m[2])];
    const tail = m[3] ? [m[3].replace(/\./g, "")] : [];
    if (min === 0) return [...numberWords(h), ...(m[3] ? [] : ["o'clock"]), ...tail];
    return [...numberWords(h), ...(min < 10 ? ["oh", ...numberWords(min)] : numberWords(min)), ...tail];
  }
  if ((m = /^\$(\d+)$/.exec(w))) return [...numberWords(Number(m[1])), "dollars"];
  if ((m = /^(\d+)%$/.exec(w))) return [...numberWords(Number(m[1])), "percent"];
  if ((m = /^(\d+)(st|nd|rd|th)$/.exec(w))) return ordinalWords(Number(m[1]));
  if ((m = /^(\d+)(am|pm|a\.m\.|p\.m\.)$/.exec(w))) return [...numberWords(Number(m[1])), m[2]!.replace(/\./g, "")];
  if ((m = /^\d+$/.exec(w)) && Number(w) < 10000) return numberWords(Number(w));
  return [word];
}



/** The phrase's words as they're said (digits spelled out), as they appear in an Attempt. */
export const phraseWords = (target: string) =>
  splitWords(target)
    .flatMap((x) => spellOut(x))
    .filter((x) => norm(x));

/** Words of a sentence; "twenty-one" and "well-known" count as their parts, like speech writes them. */
const splitWords = (text: string) => text.split(/\s+|(?<=\p{L})-(?=\p{L})/u).filter(Boolean);


// ---------- Same words, written another way ----------
// Speech recognition writes what it thinks you meant: "dunno" comes out as "don't know", "where'd"
// as "where did", "two" as "to". Said right, written differently: none of that counts as a mistake.

/** Spoken reductions and their full forms (each line: the ways to write the same thing). */
const SAME_FORMS = [
  "dunno|don't know|do not know|donno",
  "gonna|going to",
  "wanna|want to",
  "gotta|got to|have got to",
  "hafta|have to",
  "kinda|kind of",
  "sorta|sort of",
  "lotta|lot of",
  "outta|out of",
  "lemme|let me",
  "gimme|give me",
  "gotcha|got you",
  "whatcha|what are you|what do you",
  "betcha|bet you",
  "ya|you",
  "y'all|you all",
  "'cause|cause|cuz|cos|because",
  "'em|them",
  "c'mon|come on",
  "ok|okay",
  "alright|all right",
  "can't|cannot|can not",
  "won't|will not",
  "shan't|shall not",
  "ain't|am not|is not|are not",
  "o'clock|oclock|o clock",
  "a lot|alot",
  "till|until|til",
];

/** Words that sound the same: the recognizer picks one at random. */
const HOMOPHONES = [
  "to too two", "for four fore", "there their they're", "right write", "one won", "eight ate",
  "no know", "by buy bye", "here hear", "see sea", "be bee", "i eye", "our hour", "weather whether",
  "its it's", "your you're", "whose who's", "where wear ware", "wood would", "new knew", "not knot",
  "meet meat", "week weak", "pair pear", "peace piece", "sun son", "flower flour", "male mail",
  "sail sale", "tail tale", "road rode", "made maid", "plain plane", "break brake", "steal steel",
  "allowed aloud", "cell sell", "deer dear", "hole whole", "hi high", "way weigh", "wait weight",
  "red read", "blue blew", "through threw", "cereal serial",
];
const SOUND = new Map<string, string>();
for (const group of HOMOPHONES) {
  const [first, ...rest] = group.split(" ").map(key);
  for (const w of rest) SOUND.set(w, first!);
}
const SAME = SAME_FORMS.map((line) => line.split("|").map((form) => form.split(" ").map((w) => sound(w))));

/** A word reduced for matching: letters only (no apostrophes or hyphens). */
function key(w: string) {
  return norm(w).replace(/['-]/g, "");
}
/** Same as key, with sound-alike words made equal. */
function sound(w: string) {
  const k = key(w);
  if (practicing === "es") return unaccented(k);
  return SOUND.get(k) ?? k;
}

/** Contractions written out: "where'd" → where did / where would / where had. */
function expansions(w: string): string[][] {
  const n = norm(w);
  const m = /^(\p{L}+)'(d|ll|re|ve|s|m)$/u.exec(n);
  if (m) {
    const [, base, tail] = m;
    const full: Record<string, string[]> = { d: ["did", "would", "had"], ll: ["will"], re: ["are"], ve: ["have"], s: ["is", "has", "does"], m: ["am"] };
    return full[tail!]!.map((f) => [key(base!), f]);
  }
  const neg = /^(\p{L}+)n't$/u.exec(n);
  if (neg) return [[key(neg[1]!), "not"]];
  return [];
}

/** Every way to write a word, as word sequences (sound-alikes merged). */
function readings(w: string): string[][] {
  const k = key(w);
  const out = [[k], ...expansions(w)];
  for (const forms of SAME) if (forms.some((f) => f.length === 1 && f[0] === k)) out.push(...forms);
  return out.map((r) => r.map((x) => SOUND.get(x) ?? x));
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Which target words were said, in order. Like a longest common subsequence, but a heard word may
 * stand for several target words ("dunno" for "don't know") and several heard words for one
 * target word ("where did" for "where'd"), and sound-alikes ("to" / "two") count as the same.
 */
function matchWords(t: string[], h: WordScore[]): { marks: (number | null)[]; swaps: Swap[] } {
  const n = t.length;
  const m = h.length;
  const tSound = t.map(sound);
  const hSound = h.map((w) => sound(w.word));
  const tRead = t.map(readings);
  const hRead = h.map((w) => readings(w.word));
  // A step from (i, j): [target words covered, heard words used].
  const steps = (i: number, j: number): [number, number][] => {
    const found: [number, number][] = [];
    if (tSound[i] === hSound[j]) return [[1, 1]];
    // One heard word = several target words.
    for (const r of hRead[j]!) if (r.length > 1 && same(r, tSound.slice(i, i + r.length))) found.push([r.length, 1]);
    // One target word = several heard words.
    for (const r of tRead[i]!) if (r.length > 1 && same(r, hSound.slice(j, j + r.length))) found.push([1, r.length]);
    // Two forms of the same multiword expression ("going to" / "gonna" said as two pieces).
    for (const forms of SAME)
      for (const a of forms)
        if (same(a, tSound.slice(i, i + a.length)))
          for (const b of forms) if (b !== a && same(b, hSound.slice(j, j + b.length))) found.push([a.length, b.length]);
    return found;
  };
  const best = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  const memo = new Map<number, [number, number][]>();
  const at = (i: number, j: number) => {
    const id = i * (m + 1) + j;
    if (!memo.has(id)) memo.set(id, steps(i, j));
    return memo.get(id)!;
  };
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) {
      let b = Math.max(best[i + 1]![j]!, best[i]![j + 1]!);
      for (const [a, c] of at(i, j)) b = Math.max(b, a + best[i + a]![j + c]!);
      best[i]![j] = b;
    }
  const marks: (number | null)[] = new Array(n).fill(null);
  // Between two matched stretches, the words left over on each side. The same number on both
  // sides means each target word came out as the heard word in its place.
  const swaps: Swap[] = [];
  let gapT: number[] = [];
  let gapH: number[] = [];
  const closeGap = () => {
    if (gapT.length && gapT.length === gapH.length) gapT.forEach((ti, k) => swaps.push([ti, h[gapH[k]!]!.word]));
    // English: a word said with an accent still counts (amber). Words heard in its place are
    // paired by sound, in order, also when the counts differ ("tink" "it is" for "think it's").
    if (practicing === "en" && gapT.length && gapH.length) {
      let from = 0;
      for (const ti of gapT) {
        const at = gapH.slice(from).findIndex((hj) => soundsClose(t[ti]!, h[hj]!.word));
        if (at < 0) continue;
        marks[ti] = Math.min(ACCENT_MARK, h[gapH[from + at]!]!.probability);
        from += at + 1;
      }
    }
    gapT = [];
    gapH = [];
  };
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    const step = at(i, j).find(([a, c]) => best[i]![j] === a + best[i + a]![j + c]!);
    if (step) {
      closeGap();
      const [a, c] = step;
      const p = Math.min(...h.slice(j, j + c).map((w) => w.probability));
      for (let k = 0; k < a; k++) marks[i + k] = p;
      i += a;
      j += c;
    } else if (best[i + 1]![j]! >= best[i]![j + 1]!) gapT.push(i++);
    else gapH.push(j++);
  }
  while (i < n) gapT.push(i++);
  while (j < m) gapH.push(j++);
  closeGap();
  return { marks, swaps };
}

/** A word as the literal ear spells it: doubled letters collapse ("coffee" → "cofe"). */
const collapse = (w: string) => key(w).replace(/(.)\1+/g, "$1");

function distance(a: string, b: string) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++)
      row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length]!;
}

/** How close a literally-heard word is to the expected one, 0..1 ("tre" vs "three" → 0.75). */
export function likeness(heard: string, expected: string) {
  const a = collapse(heard);
  const b = collapse(expected);
  if (!a || !b) return 0;
  return a === b ? 1 : 1 - distance(a, b) / Math.max(a.length, b.length);
}

/**
 * The literal ear spells what it hears, so a word can be almost right: "tre" for "three" (the
 * th), "cap" for "cup". Pair words by spelling likeness, in order; a near miss scores below a
 * clean word, a far one counts as not said. It sometimes runs two words together
 * ("treo'clock"): a heard word may also cover two of the phrase's words.
 */
function compareLiteral(t: string[], heardWords: string[]): { marks: (number | null)[]; swaps: Swap[] } {
  const n = t.length;
  const m = heardWords.length;
  const sim = t.map((tw) => heardWords.map((hw) => likeness(hw, tw)));
  const pair = t.map((tw, i) => heardWords.map((hw) => (i + 1 < n ? likeness(hw, tw + t[i + 1]) : 0)));
  const mark = (s: number) => (s === 1 ? 0.95 : s * 0.8);
  const best = Array.from({ length: n + 2 }, () => new Array<number>(m + 1).fill(0));
  const one = (i: number, j: number) => (sim[i]![j]! >= 0.5 ? sim[i]![j]! + best[i + 1]![j + 1]! : -1);
  const two = (i: number, j: number) => (pair[i]![j]! >= 0.6 ? 2 * pair[i]![j]! + best[i + 2]![j + 1]! : -1);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      best[i]![j] = Math.max(best[i + 1]![j]!, best[i]![j + 1]!, one(i, j), two(i, j));
  const marks: (number | null)[] = new Array(n).fill(null);
  const swaps: Swap[] = [];
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (best[i]![j] === two(i, j) && two(i, j) > one(i, j)) {
      marks[i] = marks[i + 1] = mark(pair[i]![j]!);
      i += 2;
      j++;
    } else if (best[i]![j] === one(i, j)) {
      if (sim[i]![j]! < 1) swaps.push([i, heardWords[j]!]);
      marks[i++] = mark(sim[i - 1]![j]!);
      j++;
    } else if (best[i + 1]![j]! >= best[i]![j + 1]!) i++;
    else j++;
  }
  return { marks, swaps };
}

/** Marks for each verdict: green, amber, red. A missing word is crossed out. */
const VERDICT_MARK = { good: 0.95, unsure: 0.7, bad: 0.3, missing: null } as const;

export function compare(target: string, heard: Heard, lang: "en" | "es" = "en"): Attempt {
  practicing = lang;
  const t = phraseWords(target);
  // Judged word by word by the server's model (Duolingo-style): its verdicts are the colors. The
  // tip comes from the sound rules when the word turned into another one (reliable), else from it.
  const judged = heard.assessment;
  if (judged?.length === t.length) {
    // English: a "bad" word that sounded like a near twin (ship / sheep) was said with an accent.
    const marks = judged.map((j, i) =>
      lang === "en" && j.verdict === "bad" && j.heardAs && soundsClose(t[i]!, j.heardAs) ? ACCENT_MARK : (VERDICT_MARK[j.verdict] ?? null),
    );
    const confusions = judged.flatMap((j, index) => {
      if (j.verdict !== "bad" && j.verdict !== "unsure") return [];
      const rule = j.heardAs ? confusion(t[index]!, j.heardAs, lang) : null;
      if (rule) return [{ ...rule, index }];
      if (!j.tip) return [];
      const word = norm(t[index]!);
      return [{ id: "heard" as const, target: word, heard: j.heardAs ?? "", tip: `«${word}»: ${j.tip}`, index }];
    });
    // Bad words first: the tip shown is about the worst one.
    confusions.sort((a, b) => (judged[a.index]!.verdict === "bad" ? 0 : 1) - (judged[b.index]!.verdict === "bad" ? 0 : 1));
    const score = marks.reduce<number>((a, p) => a + (p ?? 0), 0) / Math.max(1, t.length);
    return { target: t.join(" "), marks, score, ...(confusions.length ? { confusions } : {}) };
  }
  if (heard.literal) {
    const { marks, swaps } = compareLiteral(t, splitWords(heard.text).flatMap(spellOut).filter((w) => key(w)));
    const score = marks.reduce<number>((a, p) => a + (p ?? 0), 0) / Math.max(1, t.length);
    return { target: t.join(" "), marks, score, heard: heard.text, confusions: confusionsOf(t, swaps) };
  }
  const h: WordScore[] = (
    heard.words?.length
      ? heard.words
      : heard.text.split(/\s+/).map((word) => ({ word, probability: heard.clarity ?? 0.85 }))
  )
    .flatMap((w) => splitWords(w.word).map((word) => ({ ...w, word })))
    .flatMap((w) => spellOut(w.word).map((word) => ({ ...w, word })))
    .filter((w) => key(w.word));
  const { marks, swaps } = matchWords(t, h);
  const score = marks.reduce<number>((a, p) => a + (p ?? 0), 0) / Math.max(1, t.length);
  return { target: t.join(" "), marks, score, confusions: confusionsOf(t, swaps) };
}

/** True when what the mic heard is mostly the line Flamingo just said (its own voice leaking in). */
export function isEcho(said: string, heard: string) {
  const mine = new Set(said.split(/\s+/).map(norm).filter(Boolean));
  const words = heard.split(/\s+/).map(norm).filter(Boolean);
  // A learner repeating the phrase Flamingo just taught ("En español se dice: … ¡Inténtalo!") says
  // a small part of its line, word for word: that's practice, not an echo. An echo covers most of it.
  return words.length >= 5 && words.filter((w) => mine.has(w)).length / words.length >= 0.8 && words.length >= mine.size * 0.6;
}
