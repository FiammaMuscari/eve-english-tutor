/**
 * This device's learner id: a random key made on the first visit and kept in this browser. It goes
 * with every request to the app's server, which keeps one progress per id: what you practice, your
 * mistakes and what Flamingo knows about you are yours alone, with no sign-in. Clearing the
 * browser's data (or another device) starts a new one.
 *
 * Imported first by main.tsx: every later request, eve's own included, carries the id.
 */
const KEY = "flamingo.learner";
export const LEARNER_HEADER = "x-flamingo-learner";

function newId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined") crypto.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function load() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && /^[A-Za-z0-9_-]{16,64}$/.test(saved)) return saved;
    const id = newId();
    localStorage.setItem(KEY, id);
    return id;
  } catch {
    return newId(); // storage blocked (private mode): an id for this visit only
  }
}

export const learnerId = load();

/**
 * What this device is learning: English (the default) or, the other way round, Spanish. The
 * Spanish side is a learner of its own on the server (the id plus "_es"): its own progress, memory
 * and sessions. Switching reloads the app, so nothing of one side is left in memory for the other.
 */
const LEARNING_KEY = "flamingo.learning";
export const learning: "en" | "es" = (() => {
  try {
    return localStorage.getItem(LEARNING_KEY) === "es" ? "es" : "en";
  } catch {
    return "en";
  }
})();
/** The id the server knows this device by, for the language being learned. */
export const learnerKey = learning === "es" ? `${learnerId}_es` : learnerId;

export function switchLearning(to: "en" | "es") {
  if (to === learning) return;
  try {
    localStorage.setItem(LEARNING_KEY, to);
  } catch {
    return;
  }
  location.reload();
}

/** This device takes an account's learner id (after signing in). True when it changed: reload to use it. */
export function adoptLearner(id: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(id) || id === learnerId) return false;
  try {
    localStorage.setItem(KEY, id);
    return true;
  } catch {
    return false;
  }
}

/** Signing out: this device gets a new id on the next load, so the account's progress stays with the account. */
export function forgetLearner() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to forget */
  }
}

if (typeof window !== "undefined" && typeof window.fetch === "function") {
  const send = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    let ours = false;
    try {
      const target = new URL(url, location.href);
      ours = target.origin === location.origin && target.pathname.startsWith("/eve/");
    } catch {
      /* not a URL we know: leave it alone */
    }
    if (!ours) return send(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set(LEARNER_HEADER, learnerKey);
    return send(input, { ...init, headers });
  };
}
