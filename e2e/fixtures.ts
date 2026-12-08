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
  level: 1,
  cefr: null,
  xp: 0,
  levelProgress: 0,
  english: { cefr: null, confidence: null, samples: 1, needs: { samples: 3, words: 30 }, signals: [] },
};

/** Answers the app's server calls, so the tests need no agent, model or voice server. */
export async function mockApi(page: Page, progress: object = MEASURED) {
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
      case "/eve/v1/flamingo/tts-warm":
      case "/eve/v1/flamingo/speech-score":
        return json({ ok: true });
      default:
        // Conversations and the server voice: not available in these tests.
        return route.fulfill({ status: 503, body: "not in tests" });
    }
  });
}

/**
 * A fake speech recognizer that behaves like Chrome on Android: it shows the words as interim
 * results and then ends WITHOUT ever marking them final (with `final: true`, like desktop and
 * Safari, it marks them final). Every browser engine gets it, so the voice flow is testable in all.
 */
export async function fakeMic(page: Page, said: string, opts: { final?: boolean } = {}) {
  await page.addInitScript(
    ({ said, final }) => {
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
          if (this.n === 1) {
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
    { said, final: opts.final ?? false },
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
      page.on("pageerror", (e) => errors.push(e));
      await use(errors);
      expect(errors, "uncaught errors in the page").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
