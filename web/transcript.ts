type Alternative = { transcript: string; confidence: number };
export type RecognitionResult = ArrayLike<Alternative> & { isFinal: boolean };

const join = (...parts: string[]) => parts.join(" ").replace(/\s+/g, " ").trim();

/**
 * What the speech recognizer heard, across restarts. Chrome ends a recognizer after each phrase
 * on Android (and after long pauses elsewhere); we start a new one each time and add up the text.
 * Android often ends a phrase without ever marking it final, so a recognizer's last words count
 * whether they're final or not: what the learner saw on screen is what gets sent.
 */
export class Transcript {
  private done = "";
  private fin = "";
  private interim = "";
  private conf: number[] = [];
  private confidences: number[] = [];

  /** A recognizer's `onresult`: all of its results so far. */
  result(results: ArrayLike<RecognitionResult>) {
    this.fin = "";
    this.interim = "";
    this.conf = [];
    for (const r of Array.from(results)) {
      const best = r[0];
      if (!best) continue;
      if (r.isFinal) {
        this.fin = join(this.fin, best.transcript);
        if (best.confidence > 0) this.conf.push(best.confidence);
      } else this.interim = join(this.interim, best.transcript);
    }
  }

  /** A recognizer's `onend`: keep everything it heard. */
  end() {
    this.done = join(this.done, this.fin, this.interim);
    this.confidences.push(...this.conf);
    this.fin = "";
    this.interim = "";
    this.conf = [];
  }

  /** Everything heard so far, including words still being recognized. */
  get text() {
    return join(this.done, this.fin, this.interim);
  }

  /** Chrome's average confidence for the final phrases, if it gave any. */
  get clarity() {
    const all = [...this.confidences, ...this.conf];
    return all.length ? all.reduce((a, c) => a + c, 0) / all.length : undefined;
  }
}
