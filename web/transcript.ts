type Alternative = { transcript: string; confidence: number };
export type RecognitionResult = ArrayLike<Alternative> & { isFinal: boolean };

const join = (...parts: string[]) => parts.join(" ").replace(/\s+/g, " ").trim();

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z0-9']/g, ""))
    .filter(Boolean);

/** How many of the phrase's words this reading contains. */
function overlap(reading: string, phrase: Set<string>) {
  return words(reading).filter((w) => phrase.has(w)).length;
}

/**
 * What the speech recognizer heard, across restarts. Chrome ends a recognizer after each phrase
 * on Android (and after long pauses elsewhere); we start a new one each time and add up the text.
 * Android often ends a phrase without ever marking it final, so a recognizer's last words count
 * whether they're final or not: what the learner saw on screen is what gets sent.
 */
export class Transcript {
  /** Each finished phrase with its alternative readings, best first (Chrome gives up to 3). */
  private done: string[][] = [];
  private fin: string[][] = [];
  private interim = "";
  private conf: number[] = [];
  private confidences: number[] = [];

  /** A recognizer's `onresult`: all of its results so far. */
  result(results: ArrayLike<RecognitionResult>) {
    this.fin = [];
    this.interim = "";
    this.conf = [];
    for (const r of Array.from(results)) {
      const best = r[0];
      if (!best) continue;
      if (r.isFinal) {
        this.fin.push(Array.from(r).map((a) => a.transcript));
        if (best.confidence > 0) this.conf.push(best.confidence);
      } else this.interim = join(this.interim, best.transcript);
    }
  }

  /** A recognizer's `onend`: keep everything it heard. */
  end() {
    this.done.push(...this.fin);
    if (this.interim) this.done.push([this.interim]);
    this.confidences.push(...this.conf);
    this.fin = [];
    this.interim = "";
    this.conf = [];
  }

  /** Everything heard so far, including words still being recognized. */
  get text() {
    return join(...[...this.done, ...this.fin].map((alts) => alts[0] ?? ""), this.interim);
  }

  /**
   * Practice: of each phrase's readings, the one closest to the phrase you were asked to say.
   * The recognizer often hesitates between near-identical readings ("for" / "four", "there" /
   * "their"); its first guess shouldn't cost you a word you said right.
   */
  textFor(target: string) {
    const phrase = new Set(words(target));
    const pick = (alts: string[]) =>
      alts.reduce((best, alt) => (overlap(alt, phrase) > overlap(best, phrase) ? alt : best), alts[0] ?? "");
    return join(...[...this.done, ...this.fin].map(pick), this.interim);
  }

  /** Chrome's average confidence for the final phrases, if it gave any. */
  get clarity() {
    const all = [...this.confidences, ...this.conf];
    return all.length ? all.reduce((a, c) => a + c, 0) / all.length : undefined;
  }
}
