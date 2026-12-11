import { test as base, expect, type Page } from "@playwright/test";

/** A learner whose English has been measured (B1), for the dashboard. */
export const MEASURED = {
  totals: { mistakes: 3, vocab: 2, sessions: 4, practiceDays: 3 },
  streakDays: 2,
  level: 4,
  cefr: "B1",
  english: {
    cefr: "B1",
    confidence: "media",
    samples: 12,
    needs: { samples: 0, words: 0 },
    signals: [
      { key: "length", label: "Largo de tus frases", value: "11.2 palabras por turno", score: 2.2 },
      { key: "variety", label: "Variedad de palabras", value: "68% distintas", score: 2.1 },
      { key: "accuracy", label: "Precisión", value: "6.0 errores cada 100 palabras", score: 2.5 },
    ],
  },
  xp: 310,
  nextLevelXp: 400,
  levelProgress: 0.4,
  clarity: 82,
  clarityTrend: [70, 75, 82],
  topCategories: [{ category: "verb-tense", count: 2 }],
  recentMistakes: [
    {
      id: "m1",
      original: "I go yesterday",
      correction: "I went yesterday",
      category: "verb-tense",
      explanation: "Pasado simple.",
    },
  ],
  vocab: [{ id: "v1", term: "to look forward to", meaning: "esperar con ganas", example: "I look forward to it." }],
  hardWords: [{ word: "three", count: 2 }],
  about: { world: "professional kitchen (line cook)", interests: ["football", "baking"] },
  review: { words: ["three"], vocab: [{ term: "call it a day", meaning: "terminar por hoy" }], due: 2, learned: 3 },
  practiceDays: [],
  todaysChallenge: null,
  currentPlan: null,
  mistakes: [],
  sessions: [],
  challenges: [],
};

/** A new learner: nothing measured yet. */
export const NEW_LEARNER = {
  ...MEASURED,
  about: { world: "", interests: [] },
  review: { words: [], vocab: [], due: 0, learned: 0 },
  level: 1,
  cefr: null,
  xp: 0,
  levelProgress: 0,
  english: { cefr: null, confidence: null, samples: 1, needs: { samples: 3, words: 30 }, signals: [] },
};

/** Answers the app's server calls, so the tests need no agent, model or voice server. */
export async function mockApi(page: Page, progress: object = MEASURED) {
  // The literal ear's model (~90 MB from Hugging Face) stays out of these tests: practice falls
  // back to the browser's recognizer, which the tests fake. e2e/literal.spec.ts covers the model.
  await page.route(/huggingface\.co|hf\.co/, (route) => route.abort());
  await page.route("**/eve/v1/**", (route) => {
    const url = new URL(route.request().url());
    const json = (body: unknown) => route.fulfill({ json: body });
    switch (url.pathname) {
      case "/eve/v1/flamingo/progress":
        return json(progress);
      case "/eve/v1/flamingo/voice-status":
        return json({ stt: false, tts: true, ttsEngine: "server" });
      case "/eve/v1/flamingo/phrase":
        return json({ text: "Good morning", meaning: "Buenos días", kind: "everyday", level: "A" });
      case "/eve/v1/flamingo/tts-stream": {
        // One tiny silent WAV per sentence, framed like the server: a 4-byte length, then the file.
        const { parts } = route.request().postDataJSON() as { parts: string[] };
        const frames = parts.map(() => {
          const wav = silentWav();
          const len = Buffer.alloc(4);
          len.writeUInt32BE(wav.length);
          return Buffer.concat([len, wav]);
        });
        return route.fulfill({ body: Buffer.concat(frames), contentType: "application/octet-stream" });
      }
      case "/eve/v1/flamingo/tts-warm":
      case "/eve/v1/flamingo/speech-score":
        return json({ ok: true });
      default:
        // Conversations and the server voice: not available in these tests.
        return route.fulfill({ status: 503, body: "not in tests" });
    }
  });
}

/** 10 ms of silence as a 16-bit mono WAV. */
function silentWav() {
  const samples = 160;
  const b = Buffer.alloc(44 + samples * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + samples * 2, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(16000, 24);
  b.writeUInt32LE(32000, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(samples * 2, 40);
  return b;
}

/**
 * Flamingo's voice without speakers: every clip "plays" and ends at once, and the page counts
 * them in `window.__plays`, so a test can check that something was said.
 */
export async function fakeSpeaker(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __plays: number };
    w.__plays = 0;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      // The silent clip that unlocks audio on the first tap isn't Flamingo speaking.
      if (this.src.startsWith("data:")) return Promise.resolve();
      w.__plays++;
      setTimeout(() => this.dispatchEvent(new Event("ended")), 30);
      return Promise.resolve();
    };
  });
}

export const plays = (page: Page) => page.evaluate(() => (window as unknown as { __plays: number }).__plays);

/**
 * A fake speech recognizer that behaves like Chrome on Android: it shows the words as interim
 * results and then ends WITHOUT ever marking them final (with `final: true`, like desktop and
 * Safari, it marks them final). Every browser engine gets it, so the voice flow is testable in all.
 */
export async function fakeMic(page: Page, said: string, opts: { final?: boolean; always?: boolean } = {}) {
  await page.addInitScript(
    ({ said, final, always }) => {
      let made = 0;
      class FakeRecognition {
        lang = "";
        continuous = false;
        interimResults = false;
        maxAlternatives = 1;
        onresult: ((e: unknown) => void) | null = null;
        onerror: ((e: unknown) => void) | null = null;
        onend: (() => void) | null = null;
        private active = false;
        private timers: number[] = [];
        private n = ++made;
        start() {
          this.active = true;
          const result = (text: string, isFinal: boolean) =>
            this.onresult?.({ results: [Object.assign([{ transcript: text, confidence: isFinal ? 0.9 : 0 }], { isFinal })] });
          if (this.n === 1 || always) {
            this.timers.push(window.setTimeout(() => result(said.split(" ")[0]!, false), 150));
            this.timers.push(window.setTimeout(() => result(said, final), 300));
            this.timers.push(window.setTimeout(() => this.end(), 450));
          } else {
            this.timers.push(
              window.setTimeout(() => {
                this.onerror?.({ error: "no-speech" });
                this.end();
              }, 5000),
            );
          }
        }
        private end() {
          if (!this.active) return;
          this.active = false;
          this.timers.forEach(clearTimeout);
          window.setTimeout(() => this.onend?.(), 0);
        }
        stop() {
          this.end();
        }
        abort() {
          this.onerror?.({ error: "aborted" });
          this.end();
        }
      }
      Object.assign(window, { SpeechRecognition: FakeRecognition, webkitSpeechRecognition: FakeRecognition });
    },
    { said, final: opts.final ?? false, always: opts.always ?? false },
  );
}

/** Flamingo stays quiet: the tests check the app, not the speakers. */
export async function quiet(page: Page) {
  await page.addInitScript(() => localStorage.setItem("flamingo.voiceOn", "false"));
}

/** Fails the test on any uncaught error in the page. */
export const test = base.extend<{ pageErrors: Error[] }>({
  pageErrors: [
    async ({ page }, use) => {
      const errors: Error[] = [];
      // WebKit reports a request cut short by a reload or a navigation as a page error ("Fetch API
      // cannot load … due to access control checks"): the page was leaving, nothing broke.
      page.on("pageerror", (e) => void (/due to access control checks/.test(String(e)) || errors.push(e)));
      await use(errors);
      expect(errors, "uncaught errors in the page").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
