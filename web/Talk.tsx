import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { tr } from "./i18n";
import { useEveAgent } from "eve/react";
import { CapybaraArt, FlamingoArt, LagoonArt, LeavesArt } from "./art";
import { ChatIcon, MicIcon, RestartIcon, SkipIcon, SlidersIcon, SpeakerIcon, StopIcon, TapHand, TypeIcon } from "./icons";
import { audioContext, level } from "./meter";
import {
  browserSttAvailable,
  NO_RECOGNITION,
  getVoiceStatus,
  speak,
  startListening,
  stopSpeaking,
  warmUpVoice,
  type Engine,
  type Heard,
  type Listener,
  speakLive,
  preloadClips,
  unlockVoice,
  MicYielded,
  type VoiceStatus,
  type WordScore,
} from "./voice";
import { Account } from "./account";
import { learnerKey, learning, switchLearning } from "./learner";
import { getTheme, setTheme, type Theme } from "./theme";
import { LOCAL_PHRASES, LOCAL_PHRASES_ES, PRACTICE_INTROS, PRACTICE_INTROS_ES } from "./lines";
import { nextClockRuns, SILENCE_CLOSE_MS, turnPause, voiceGate } from "./turn";
import { compare, grade, isEcho, norm, PASS, phraseWords, type Attempt } from "./practice";
import { setSound, SPEEDS, useSound, VOICES } from "./sound";
import { useInstall } from "./install";
import { isMobile, useWakeLock } from "./device";
import { literalState, onLiteralState, preloadLiteral } from "./literal";

type Part = { type: string; text?: string; id?: string };
type Msg = { id: string; role: string; parts: Part[] };
type Mode = "idle" | "listening" | "transcribing" | "thinking" | "speaking";

// Hidden notes for the agent (must match agent/lib/markers.ts).
const START_RE = /^\[start(?::\s*[\w-]+)?\]$/;
/** "Siguiente" in a topic chat: Flamingo shows the solution, then the next exercise. */
const NEXT_RE = /^\[next\]$/;
const SPANISH_NOTE = /\n*\[I said this in Spanish[\s\S]*?\]/g;
const SPEECH_CHECK = /\n*\[Speech check:([^\]]*)\]/;
const cleanText = (text: string) => text.replace(SPEECH_CHECK, "").replace(SPANISH_NOTE, "").trim();

/**
 * The ways in, few on purpose: each one matches a skill in agent/skills/. Travel, food and the
 * other scenes are still skills: Flamingo moves into them when the chat (or your world) goes there.
 */
const ALL_TOPICS = [
  { id: "", emoji: "🎲", label: tr("Libre"), tint: "t-pink" },
  { id: "pronunciation", emoji: "🎯", label: tr("Pronunciar"), tint: "t-gold" },
  { id: "small-talk", emoji: "☕", label: tr("Charla"), tint: "t-chat" },
  { id: "work", emoji: "💼", label: tr("Trabajo"), tint: "t-lilac" },
];
const TOPICS = ALL_TOPICS;

/**
 * The Chat popup keeps the latest 20 (phrases practiced, or lines of the chat): the oldest goes
 * away as a new one comes in. Oldest at the top, newest at the bottom, opened at the bottom.
 */
const HISTORY_MAX = 20;

/** In a chat Flamingo may end with `Say: "…"`: a phrase to repeat, shown as a card and scored. */
const PHRASE_RE = /Say:\s*["“]([^"”]+)["”]/i;

// ---------- Pronunciation scores ----------
// Whisper scores every word; we keep the last sentences' scores on this device to color them.
const SCORES_KEY = "flamingo.scores";
const scores = new Map<string, WordScore[]>(JSON.parse(localStorage.getItem(SCORES_KEY) ?? "[]"));
function saveScores(text: string, words: WordScore[]) {
  scores.set(text.trim(), words);
  localStorage.setItem(SCORES_KEY, JSON.stringify([...scores].slice(-60)));
}
/** Sentences sent before Whisper scored them: shown in gray until their colors arrive. */
const pending = new Set<string>();
const ATTEMPTS_KEY = "flamingo.attempts";
const attempts = new Map<string, Attempt>(JSON.parse(localStorage.getItem(ATTEMPTS_KEY) ?? "[]"));
function saveAttempt(text: string, attempt: Attempt) {
  attempts.set(text.trim(), attempt);
  localStorage.setItem(ATTEMPTS_KEY, JSON.stringify([...attempts].slice(-60)));
}

/** A reply as it's spoken: an opening quote may lose its pair only once the reply is complete. */
const spokenForm = (text: string) => text.replace(/^"/, "");

/** Long lines get a smaller font, not more height: the screen keeps its places. */
const lineSize = (text?: string) => (!text ? "" : text.length > 200 ? "longer" : text.length > 110 ? "long" : "");

/**
 * The learner's pace: how long an exercise waits before "Siguiente" comes by itself (topic chats),
 * and how long the review of weak words stays (practice). "Sin reloj" waits for your tap.
 */
const PACES = {
  calm: { label: tr("Tranquilo"), hint: tr("2 minutos por ejercicio"), next: 120_000, review: 25_000 },
  normal: { label: tr("Ágil"), hint: tr("1 minuto por ejercicio"), next: 60_000, review: 12_000 },
  off: { label: tr("Sin reloj"), hint: tr("Nada pasa solo: tú decides cuándo seguir"), next: null, review: null },
} as const;
type Pace = keyof typeof PACES;
/** After a clean pass: time to see your green words before the next phrase. */
const PASS_PAUSE_MS = 2500;
/**
 * Room between Flamingo's last word and the mic opening by itself. Short, so an answer that comes
 * right away isn't cut (the mic already waits out the echo of Flamingo's voice, voice.ts), and it
 * then simply waits for your voice.
 */
const MIC_GAP_MS = 300;
const CHEERS =
  learning === "es"
    ? ["¡Muy bien! 🎉", "¡Excelente! ✨", "¡Perfecto! 🎯", "¡Eso es! 🔥", "¡Genial! 💪", "¡Me encanta! 🦩", "¡Qué bien suena! 😎"]
    : ["Nice! 🎉", "Great job! ✨", "Spot on! 🎯", "Nailed it! 🔥", "Awesome! 💪", "Love it! 🦩", "Smooth! 😎"];
/** Pronunciar's opening lines and the app's own phrases, in the language being learned. */
const INTROS = learning === "es" ? PRACTICE_INTROS_ES : PRACTICE_INTROS;
const OWN_PHRASES = learning === "es" ? LOCAL_PHRASES_ES : LOCAL_PHRASES;

/** The target phrase, each word colored by how well it was said (missed words in red, crossed). */
function AttemptView({ attempt, onWord }: { attempt: Attempt; onWord: (w: string) => void }) {
  return (
    <span className="attempt">
      <span className={`clarity ${grade(attempt.score)}`}>{Math.round(attempt.score * 100)}%</span>
      {attempt.target.split(" ").map((tok, i) => {
        const p = attempt.marks[i];
        return (
          <span key={i}>
            <span
              role="button"
              className={`w ${p == null ? "bad missed" : grade(p)}`}
              onClick={(e) => {
                e.stopPropagation();
                onWord(norm(tok));
              }}
            >
              {tok}
            </span>{" "}
          </span>
        );
      })}
      {attempt.heard && (
        <span className="heard-literal">
          {tr("Escuché:")} <i>«{attempt.heard}»</i>
        </span>
      )}
      {/* One contrast at a time: the first word that came out as another one, and what to change. */}
      {attempt.confusions?.[0] && <span className="confusion">👂 {attempt.confusions[0].tip}</span>}
    </span>
  );
}

const clarityOf = (text: string) => {
  const m = /clarity (\d+)%/.exec(SPEECH_CHECK.exec(text)?.[1] ?? "");
  return m ? Number(m[1]) / 100 : null;
};

const textOf = (m: Msg) =>
  m.parts
    .filter((p) => p.type === "text" && p.text)
    .map((p) => p.text)
    .join("")
    .replace(/<think>[\s\S]*?(<\/think>|$)/g, "")
    .replace(/^"([\s\S]*)"$/, "$1")
    .trim();

/** Sends the scores of something said: unclear words, and the ones heard well (they move the spaced review). */
function reportSpeech(heard: Heard, attempt?: Attempt, chat = false) {
  const said = attempt
    ? attempt.target.split(" ").filter((_, i) => (attempt.marks[i] ?? 0) >= 0.8)
    : (heard.words ?? []).filter((w) => w.probability >= 0.8).map((w) => w.word);
  void fetch("/eve/v1/flamingo/speech-score", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      clarity: heard.clarity,
      unclear: heard.unclear?.map((u) => u.word) ?? [],
      said: said.map(norm).filter(Boolean),
      ...(chat ? { chat: true } : {}),
    }),
  }).catch(() => {});
}

function withNotes(heard: Heard, attempt?: Attempt) {
  let message = heard.text;
  if (heard.translation) message += `\n\n[I said this in Spanish. English translation: "${heard.translation}"]`;
  const check: string[] = [];
  if (heard.clarity != null && !heard.translation) check.push(`clarity ${Math.round(heard.clarity * 100)}%`);
  if (attempt) {
    check.push(`target "${attempt.target}"`);
    check.push(`target match ${Math.round(attempt.score * 100)}%`);
    const missed = attempt.target.split(" ").filter((_, i) => attempt.marks[i] == null);
    if (missed.length) check.push(`missed words: ${missed.map(norm).join(", ")}`);
    const swap = attempt.confusions?.[0];
    if (swap) check.push(`"${swap.target}" sounded like "${swap.heard}"`);
  }
  if (heard.unclear?.length)
    check.push(
      `unclear words: ${heard.unclear
        .map((w) => `${w.word.replace(/[^\w'-]/g, "")} (${Math.round(w.probability * 100)}%)`)
        .join(", ")}`,
    );
  if (check.length) message += `\n\n[Speech check: ${check.join("; ")}]`;
  return message;
}

/**
 * Learner text, colored by how clearly each word was heard: green (clear), amber (almost),
 * red (try again). Tapping a word opens a tip on how to say it.
 */
function LearnerText({ text, onWord }: { text: string; onWord?: (word: string) => void }) {
  const unclear = new Set(
    (/unclear words:\s*(.*)$/.exec(SPEECH_CHECK.exec(text)?.[1] ?? "")?.[1] ?? "")
      .split(",")
      .map((s) => norm(s.replace(/\(.*\)/, "")))
      .filter(Boolean),
  );
  const clean = cleanText(text);
  const words = scores.get(clean) ?? [];
  let next = 0;
  if (pending.has(clean)) return <span className="scoring">{clean}</span>;
  return (
    <>
      {clean.split(/(\s+)/).map((tok, i) => {
        const n = norm(tok);
        if (!n) return tok;
        let p: number | undefined;
        for (let j = next; j < Math.min(next + 4, words.length); j++)
          if (norm(words[j]!.word) === n) {
            p = words[j]!.probability;
            next = j + 1;
            break;
          }
        if (p === undefined && unclear.has(n)) p = 0.4;
        if (p === undefined) return tok;
        return (
          <span
            key={i}
            className={`w ${grade(p)}`}
            role={onWord ? "button" : undefined}
            title={`${Math.round(p * 100)}%`}
            onClick={(e) => {
              if (!onWord) return;
              e.stopPropagation();
              onWord(n);
            }}
          >
            {tok}
          </span>
        );
      })}
    </>
  );
}

/** A small colored dot with how clearly the whole sentence was heard. */
function Clarity({ text }: { text: string }) {
  const words = scores.get(cleanText(text));
  const c = clarityOf(text) ?? (words?.length ? words.reduce((a, w) => a + w.probability, 0) / words.length : null);
  if (c === null) return null;
  return (
    <span className={`clarity ${grade(c)}`} title="Pronunciation clarity">
      {Math.round(c * 100)}%
    </span>
  );
}

const translations = new Map<string, Promise<string>>();

/** Translations still loading on screen ("Traduciendo…"): the "Siguiente" clock waits for them. */
const loading = new Set<symbol>();
const loadingListeners = new Set<() => void>();
function markLoading(key: symbol, on: boolean) {
  if (on) loading.add(key);
  else loading.delete(key);
  for (const listener of loadingListeners) listener();
}
function useTranslating() {
  const [busy, setBusy] = useState(loading.size > 0);
  useEffect(() => {
    const update = () => setBusy(loading.size > 0);
    loadingListeners.add(update);
    update();
    return () => void loadingListeners.delete(update);
  }, []);
  return busy;
}

/** Spanish translation, cached. Resolves "" on failure, and failures are never cached (tap again = retry). */
function translate(text: string) {
  if (!translations.has(text))
    translations.set(
      text,
      fetch("/eve/v1/flamingo/translate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      })
        .then(async (r) => {
          const body = (await r.json()) as { translation?: unknown };
          if (!r.ok || typeof body.translation !== "string" || !body.translation.trim()) throw new Error("no translation");
          return body.translation;
        })
        .catch(() => {
          translations.delete(text);
          return "";
        }),
    );
  return translations.get(text)!;
}

/**
 * A line with a small ▸ that expands its Spanish translation (light italic).
 * `open` can be controlled: the main captions share one sticky setting, so once the learner
 * opens translations they keep expanding automatically for every new line.
 */
function Translatable({
  text,
  children,
  open: controlled,
  onToggle,
}: {
  text: string;
  children?: ReactNode;
  open?: boolean;
  onToggle?: (open: boolean) => void;
}) {
  const [local, setLocal] = useState(false);
  const open = controlled ?? local;
  const [es, setEs] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const clean = cleanText(text);
  // A new line forgets the old translation; closing keeps it, so it can fade out instead of vanishing.
  useEffect(() => setEs(null), [clean]);
  const waiting = open && es === null;
  useEffect(() => {
    if (!waiting) return;
    const key = Symbol(clean);
    markLoading(key, true);
    return () => markLoading(key, false);
  }, [waiting]);
  useEffect(() => {
    if (!open) return;
    let alive = true; // a slow answer for an older line must not land under this one
    void (async () => {
      // A busy model shouldn't flash an error: retry quietly ("Traduciendo…" stays) before giving up.
      for (const wait of [0, 1500, 4000]) {
        if (wait) await new Promise((r) => setTimeout(r, wait));
        if (!alive) return;
        const t = await translate(clean);
        if (!alive) return;
        if (t) return setEs(t);
      }
      setEs("");
    })();
    return () => {
      alive = false;
    };
  }, [clean, open, attempt]);
  return (
    <span className={`translatable ${open ? "tr-open" : ""}`}>
      {/* only the English shrinks; the Spanish keeps its own size, so nothing moves twice */}
      <span className="tr-en">{children ?? clean}</span>
      <button
        className={`tr-toggle ${open ? "open" : ""}`}
        title={open ? tr("Ocultar traducción") : tr("Ver traducción")}
        aria-label={open ? tr("Ocultar traducción") : tr("Ver traducción")}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          (onToggle ?? setLocal)(!open);
        }}
      >
        {open ? (
          <svg viewBox="0 0 12 12" aria-hidden>
            <path d="M3 3 L9 9 M9 3 L3 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        ) : (
          "▸"
        )}
      </button>
      <span className="tr-wrap" aria-hidden={!open}>
       <span className="tr-text">
        {es === null ? (
          open ? tr("Traduciendo…") : ""
        ) : es ? (
          es
        ) : (
          <button
            className="tr-retry"
            onClick={(e) => {
              e.stopPropagation();
              setEs(null);
              setAttempt((n) => n + 1);
            }}
          >
            {tr("No se pudo traducir · reintentar ↻")}
          </button>
        )}
       </span>
      </span>
    </span>
  );
}

function useSetting<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    const saved = localStorage.getItem(`flamingo.${key}`);
    return saved ? (JSON.parse(saved) as T) : initial;
  });
  useEffect(() => localStorage.setItem(`flamingo.${key}`, JSON.stringify(value)), [key, value]);
  return [value, setValue] as const;
}

/** The heart of the app: Flamingo in a circle that breathes with whoever is speaking. */
function Orb({
  mode,
  synthetic,
  onClick,
  label,
  hint = false,
  waiting = false,
}: {
  mode: Mode;
  synthetic: boolean;
  onClick: () => void;
  label: string;
  /** Flamingo is about to speak (its voice is on the way): a small "loading" sign on the orb. */
  waiting?: boolean;
  /** After a while with no touch, a faint hand taps Flamingo to show where to tap. */
  hint?: boolean;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [showHint, setShowHint] = useState(false);
  useEffect(() => {
    setShowHint(false);
    if (!hint || mode !== "idle") return;
    let timer = 0;
    const arm = () => {
      setShowHint(false);
      clearTimeout(timer);
      timer = window.setTimeout(() => setShowHint(true), 5000);
    };
    arm();
    window.addEventListener("pointerdown", arm);
    window.addEventListener("keydown", arm);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", arm);
      window.removeEventListener("keydown", arm);
    };
  }, [hint, mode]);
  // The orb follows the voice only while there is one: no work per frame while it's quiet.
  useEffect(() => {
    const metered = mode === "listening" || (mode === "speaking" && !synthetic);
    if (!metered) {
      ref.current?.style.setProperty("--level", "0");
      return;
    }
    let raf = 0;
    let smooth = 0;
    const tick = () => {
      smooth = smooth * 0.7 + level() * 0.3;
      ref.current?.style.setProperty("--level", smooth.toFixed(3));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [mode, synthetic]);
  // Little life: every few seconds (at random) Flamingo looks back, tilts its head, nods or scratches.
  const [act, setAct] = useState("");
  useEffect(() => {
    let timer = 0;
    const next = () => {
      timer = window.setTimeout(() => {
        const acts = ["look-back", "tilt", "nod", "scratch", "tilt"];
        setAct(acts[Math.floor(Math.random() * acts.length)]!);
        timer = window.setTimeout(() => {
          setAct("");
          next();
        }, 1500);
      }, 2500 + Math.random() * 6000);
    };
    next();
    return () => clearTimeout(timer);
  }, []);
  return (
    <button
      ref={ref}
      className={`orb ${mode} ${synthetic ? "synthetic" : ""} ${waiting ? "voice-wait" : ""}`}
      onClick={onClick}
      aria-label={label}
      aria-busy={waiting || undefined}
    >
      {waiting && (
        <span className="orb-wait" aria-hidden="true">
          <SpeakerIcon />
          <span className="dots"><i /><i /><i /></span>
        </span>
      )}
      <span className="ring r3" />
      <span className="ring r2" />
      <span className="ring r1" />
      <span className="core">
        <LagoonArt className="orb-scene" />
        <FlamingoArt className={`orb-flamingo ${act}`} inWater />
      </span>
      <TapHand className={`tap-hand ${showHint ? "on" : ""}`} />
    </button>
  );
}

export function Talk({ active = true }: { active?: boolean }) {
  const agent = useEveAgent({ prewarm: true });
  // Speech goes through the server's Kokoro (it falls back to the device voice by itself).
  const [voice, setVoice] = useState<VoiceStatus>({ stt: false, tts: true });
  const [voiceOn, setVoiceOn] = useSetting("voiceOn", true);
  const [engine, setEngine] = useSetting<Engine>("engine", "whisper");
  const [review, setReview] = useSetting("review", false);
  const [handsFree, setHandsFree] = useSetting("handsFree", true);
  const [pace, setPace] = useSetting<Pace>("pace", "calm");
  const { next: nextMs, review: reviewMs } = PACES[pace] ?? PACES.calm;
  const NEXT_MS: number = nextMs ?? 60_000; // the clock's full length (unused while there's no clock)
  const handsFreeRef = useRef(handsFree);
  handsFreeRef.current = handsFree && active;
  const [showTr, setShowTr] = useSetting("showTranslation", false);
  const [theme, setThemeState] = useState<Theme>(getTheme);
  const [savedTopic, setTopic] = useSetting("topic", "");
  // A topic saved before it left the start screen (Viajes, Comida) falls back to Libre.
  const topic = TOPICS.some((t) => t.id === savedTopic) ? savedTopic : "";
  const [sessionTopic, setSessionTopic] = useState("");
  const [drill, setDrill] = useState<{ phrase: string; meaning?: string; tries: number } | null>(null);
  const drillRef = useRef(drill);
  drillRef.current = drill;
  /** Flamingo's feedback on the current phrase (cleared when a new phrase comes). */
  const [feedback, setFeedback] = useState<string | null>(null);
  const recentPhrases = useRef<string[]>([]);
  /** Bumped on every restart: async steps from an older round check it and stop. */
  const round = useRef(0);
  const [panel, setPanel] = useState<"none" | "settings" | "history" | "type" | "tip">("none");
  const [, setScored] = useState(0); // bumps when background scores arrive, to repaint colors
  const [tip, setTip] = useState<{ word: string; text: string | null } | null>(null);
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [speaking, setSpeaking] = useState<false | "metered" | "synthetic">(false);
  const [live, setLive] = useState("");
  const [error, setError] = useState<string | null>(null);
  /** A gentle, passing note ("didn't hear you"): not an error, it fades by itself. */
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 4000);
    return () => clearTimeout(t);
  }, [note]);
  // An error goes away by itself after a while too (tap it to close it sooner): it floats over the
  // screen and must not stay in the way.
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 8000);
    return () => clearTimeout(t);
  }, [error]);
  const [draft, setDraft] = useState("");
  const listener = useRef<Listener | null>(null);
  /** The latest live transcript and when it changed: hands-free ends a turn on it when there's no mic meter (phones). */
  const liveAt = useRef({ text: "", at: 0 });
  const listeningRef = useRef(false);
  listeningRef.current = listening;
  /** The mic is opening (it waits for Flamingo's voice to fade first). */
  const starting = useRef(false);
  /** The open mic has heard a voice (until then it's only waiting for you). */
  const [voiced, setVoiced] = useState(false);
  /** Practice: a pass is showing its colors before the next phrase; the mic stays closed. */
  const passing = useRef(false);
  /** Your last try at the practice phrase (passes aren't sent to the agent, so they live here). */
  const [practiceAttempt, setPracticeAttempt] = useState<Attempt | null>(null);
  /** This session's practice, phrase by phrase (the last try of each): the Chat popup shows it. */
  const [practiced, setPracticed] = useState<{ phrase: string; attempt: Attempt }[]>([]);
  /** Badly said words to look at before the next phrase. */
  const [toReview, setToReview] = useState<string[] | null>(null);
  const reviewDone = useRef<(() => void) | null>(null);
  const reviewTimer = useRef(0);
  const prevStatus = useRef(agent.status);

  const allMessages = (agent.messages as unknown as Msg[]).map((m) => ({ ...m, text: textOf(m) }));
  const messages = allMessages.filter((m) => m.text && !START_RE.test(m.text) && !NEXT_RE.test(m.text));
  const busy = agent.status === "busy";
  /** A topic was started and not left: the talk screen (and its dock) stays, even between turns or on an error. */
  const [inSession, setInSession] = useState(false);
  const started = inSession || messages.length > 0 || busy || sessionTopic === "pronunciation";
  useWakeLock(started && active);
  const lastFlamingo = [...messages].reverse().find((m) => m.role === "assistant");
  // After "Siguiente" your line is empty: the new exercise hasn't been answered yet.
  const lastUser = [...allMessages].reverse().find((m) => m.role === "user" && m.text);
  const lastMine = lastUser && NEXT_RE.test(lastUser.text) ? undefined : [...messages].reverse().find((m) => m.role === "user");
  // Pronunciation practice: the app picks each phrase; in chat, Flamingo may ask with Say: "…".
  const practice = sessionTopic === "pronunciation";
  const practiceRef = useRef(practice);
  practiceRef.current = practice;
  // Practice listens with the literal ear once it's on this device (literal.ts). Computers only:
  // on a phone its 110 MB download and its model on the main thread froze the screen right when
  // practice starts (Flamingo's first line came late or never), and reading a phrase took many
  // seconds. Phones use the phone's own recognizer, like every other topic.
  const literal = useSyncExternalStore(onLiteralState, literalState);
  useEffect(() => {
    // (English only: the literal ear is an English model.)
    if (practice && !isMobile && learning === "en") preloadLiteral();
  }, [practice]);
  const target = practice ? drill?.phrase : lastFlamingo ? PHRASE_RE.exec(lastFlamingo.text)?.[1]?.trim() : undefined;
  const activeEngine: Engine = engine === "whisper" && !voice.stt && browserSttAvailable() ? "browser" : engine;

  // Speaking comes before thinking: Flamingo starts talking while the rest of its reply is written.
  const mode: Mode = listening
    ? "listening"
    : transcribing
      ? "transcribing"
      : speaking
        ? "speaking"
        : busy
          ? "thinking"
          : "idle";

  // Topic chats (Charla, Trabajo): "Siguiente" shows the solution and the next
  // exercise, by tap or after a minute. The minute only runs while the exercise just sits there.
  const topicChat = !practice; // every chat, Libre too: the same buttons everywhere
  const translating = useTranslating();
  const nextLeftRef = useRef(NEXT_MS);
  const [nextLeft, setNextLeft] = useState(NEXT_MS);
  // Each new exercise from Flamingo gets the whole time (and a new pace starts over).
  useEffect(() => {
    nextLeftRef.current = NEXT_MS;
    setNextLeft(NEXT_MS);
  }, [lastFlamingo?.id, NEXT_MS]);
  const clockRuns = nextMs !== null && nextClockRuns({
    topicChat,
    hasExercise: !!lastFlamingo && agent.status === "idle",
    mode,
    panelOpen: panel !== "none",
    translating,
    hidden: !active,
  });
  useEffect(() => {
    if (!clockRuns) return;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      if (!document.hidden) nextLeftRef.current = Math.max(0, nextLeftRef.current - (now - last));
      last = now;
      setNextLeft(Math.ceil(nextLeftRef.current / 1000) * 1000); // a repaint per second, not per tick
      if (nextLeftRef.current <= 0) {
        clearInterval(timer);
        goNext();
      }
    }, 250);
    return () => clearInterval(timer);
  }, [clockRuns]);

  /** Topic chat: the solution to this exercise, then the next one (never a skip without it). */
  function goNext() {
    if (agent.status !== "idle") return;
    round.current++; // pending steps of the old exercise (opening the mic) stop here
    stopSpeaking();
    setSpeaking(false);
    if (listeningRef.current) {
      listener.current?.cancel();
      setListening(false);
      setLive("");
    }
    setPanel("none");
    nextLeftRef.current = NEXT_MS;
    setNextLeft(NEXT_MS);
    void send("[next]");
  }

  useEffect(() => {
    // Load Kokoro on the server while the learner picks a topic: the first line then plays at once.
    warmUpVoice();
    void getVoiceStatus().then(setVoice);
  }, []);

  const sound = useSound();
  const install = useInstall();

  // Prefetch the translation of each new Flamingo line so the ▸ opens instantly.
  useEffect(() => {
    // Only when translations are open: otherwise it would compete with the next reply for the model.
    if (showTr && lastFlamingo && agent.status === "idle") void translate(lastFlamingo.text);
  }, [lastFlamingo?.text, agent.status, showTr]);

  /** True from the moment Flamingo is about to speak until its voice starts: the screen shows it. */
  const [voiceWait, setVoiceWait] = useState(false);
  // The sign never outlives its reason: the mic opening ends it, and so does a long wait.
  useEffect(() => {
    if (!voiceWait) return;
    if (listening) return setVoiceWait(false);
    if (busy) return; // Flamingo is still writing its reply: the sign stays
    const limit = window.setTimeout(() => setVoiceWait(false), 15_000);
    return () => clearTimeout(limit);
  }, [voiceWait, listening, busy]);
  async function say(text: string | string[]) {
    if (!voiceOn) return;
    // Never talk over an open mic: it would record Flamingo's own voice.
    if (listeningRef.current || starting.current) {
      listener.current?.cancel();
      listener.current = null;
      setListening(false);
      setLive("");
    }
    setVoiceWait(true);
    try {
      await speak(text, voice.tts, (metered) => {
        setVoiceWait(false);
        setSpeaking(metered ? "metered" : "synthetic");
      });
    } finally {
      setVoiceWait(false);
      setSpeaking(false);
    }
  }

  /**
   * The next practice phrase is asked for ahead of time (and its recording fetched), so tapping
   * Flamingo or "Siguiente" shows and says it at once instead of waiting for the server.
   */
  const phraseAhead = useRef<Promise<{ text: string; meaning?: string }> | null>(null);
  function phraseSoon() {
    phraseAhead.current ??= fetchPhrase();
  }
  useEffect(() => {
    if (topic !== "pronunciation") return;
    phraseSoon();
    if (learning === "en") preloadClips(PRACTICE_INTROS); // the recordings are English
  }, [topic]);

  async function nextPhrase() {
    const r = await (phraseAhead.current ?? fetchPhrase());
    phraseAhead.current = null;
    recentPhrases.current.push(r.text);
    setDrill({ phrase: r.text, meaning: r.meaning, tries: 0 });
    setFeedback(null);
    phraseSoon(); // the one after this, while you practice
    return r.text;
  }

  async function fetchPhrase(): Promise<{ text: string; meaning?: string }> {
    let r: { text: string; meaning?: string };
    const wait = new AbortController();
    const limit = window.setTimeout(() => wait.abort(), 3000);
    try {
      const res = await fetch("/eve/v1/flamingo/phrase", {
        method: "POST",
        headers: { "content-type": "application/json" },
        // The phrase on screen isn't in the list yet when the next one is asked for ahead of time.
        body: JSON.stringify({ recent: [...recentPhrases.current, drillRef.current?.phrase ?? ""].filter(Boolean).slice(-25) }),
        signal: wait.signal,
      });
      if (!res.ok) throw new Error(`phrase ${res.status}`);
      r = (await res.json()) as { text: string; meaning?: string };
      if (!r?.text) throw new Error("no phrase");
    } catch {
      // The server didn't answer in time: one of the app's own phrases, so practice never hangs.
      const fresh = OWN_PHRASES.filter((p) => !recentPhrases.current.includes(p));
      const pool = fresh.length ? fresh : OWN_PHRASES;
      r = { text: pool[Math.floor(Math.random() * pool.length)]! };
    } finally {
      clearTimeout(limit);
    }
    preloadClips([r.text]);
    return r;
  }

  /**
   * Flamingo speaks its reply while it's still being written: each finished sentence goes to the
   * voice right away, so there's no silence waiting for the whole reply. `before` is the reply
   * that was on screen when the turn started (never read again).
   */
  const liveReply = useRef<{ before?: string; id?: string; said: number; speaker?: ReturnType<typeof speakLive> } | null>(null);
  useEffect(() => {
    const l = liveReply.current;
    if (!busy || !l || !voiceOn || retrying.current || !lastFlamingo || lastFlamingo.id === l.before) return;
    if (l.id !== lastFlamingo.id) Object.assign(l, { id: lastFlamingo.id, said: 0, speaker: undefined });
    // Up to the last finished sentence ("…. " / "…? "): the rest may still change.
    const text = spokenForm(lastFlamingo.text);
    let end = 0;
    for (const m of text.matchAll(/[.!?…]+["”')\]]*\s/g)) end = m.index + m[0].length;
    if (end <= l.said) return;
    if (!l.speaker) {
      setVoiceWait(true);
      l.speaker = speakLive(voice.tts, (metered) => {
        setVoiceWait(false);
        setSpeaking(metered ? "metered" : "synthetic");
      });
    }
    l.speaker.push(text.slice(l.said, end));
    l.said = end;
  }, [lastFlamingo?.text, busy]);

  // When Flamingo finishes a reply, say what's left of it, then (hands-free) open the mic.
  // Pronunciar never talks to the agent: its phrases and scores are all in the app.
  useEffect(() => {
    if (prevStatus.current !== "busy" && agent.status === "busy")
      liveReply.current = { before: lastFlamingo?.id, said: 0 };
    if (prevStatus.current === "busy" && agent.status === "idle" && lastFlamingo && !retrying.current) {
      const myRound = round.current;
      const l = liveReply.current;
      liveReply.current = null;
      void (async () => {
        if (l?.speaker && l.id === lastFlamingo.id) {
          l.speaker.push(spokenForm(lastFlamingo.text).slice(l.said));
          await l.speaker.end();
          setVoiceWait(false);
          setSpeaking(false);
        } else await say(lastFlamingo.text);
        await autoListen(myRound);
      })();
    }
    prevStatus.current = agent.status;
  }, [agent.status]);

  // A turn that takes too long (the local model is stuck or queued): offer a retry, never a frozen app.
  const lastSent = useRef("");
  const retrying = useRef(false);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!busy) return;
    const timer = setTimeout(() => setSlow(true), 40_000);
    return () => clearTimeout(timer);
  }, [busy]);

  async function retryTurn() {
    setSlow(false);
    retrying.current = true; // the cancelled turn going idle must not replay the old line
    liveReply.current = null;
    stopSpeaking();
    try {
      await agent.cancel();
    } catch {
      /* already over */
    }
    retrying.current = false;
    await send(lastSent.current);
  }

  async function send(text: string) {
    if (!text.trim() || agent.status === "resuming") return;
    lastSent.current = text.trim();
    setError(null);
    warmUpVoice(); // while the model thinks, the voice gets ready for its reply
    setVoiceWait(voiceOn); // from now until Flamingo's voice starts, the orb shows it's coming
    if (session.current && !START_RE.test(text.trim()) && !NEXT_RE.test(text.trim())) session.current.turns++;
    try {
      await agent.send(text.trim());
    } catch (err) {
      // A session that crashed or ended can't take more turns: start a fresh one and resend.
      if (!/no longer active|SessionNotActive/i.test(`${(err as Error).name} ${(err as Error).message}`)) {
        setVoiceWait(false);
        setError(String((err as Error).message ?? err));
        return;
      }
      agent.newSession();
      await agent.send(text.trim()).catch((e: Error) => setError(e.message));
    }
  }

  function begin(chosen = topic) {
    unlockVoice(); // this tap lets Flamingo speak a moment later, when its line is ready
    const myRound = ++round.current;
    startSession(chosen);
    setInSession(true);
    setSessionTopic(chosen);
    setDrill(null);
    setFeedback(null);
    // Pronunciation practice: Flamingo speaks first (one short line, then the phrase, in one go),
    // and only then the mic opens.
    if (chosen === "pronunciation") {
      setVoiceWait(voiceOn); // shown at once: the tap was heard, Flamingo is about to speak
      void nextPhrase().then(async (p) => {
        if (myRound !== round.current) return;
        await say([INTROS[Math.floor(Math.random() * INTROS.length)]!, p]);
        await autoListen(myRound);
      });
    }
    else void send(chosen ? `[start: ${chosen}]` : "[start]");
  }

  /** Stop everything from the current round (voice, pending steps) and clear the chat. */
  /**
   * This session, as the app sees it: when it started and how many times you spoke. Leaving it
   * (Nueva, another topic, closing the app) tells the server, so it counts in your progress even
   * without a goodbye to Flamingo.
   */
  const session = useRef<{ id: string; topic: string; turns: number; startedAt: string } | null>(null);
  function startSession(topic: string) {
    const id = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    session.current = { id, topic, turns: 0, startedAt: new Date().toISOString() };
  }
  function endSession(closing = false) {
    const s = session.current;
    session.current = null;
    if (!s?.turns) return;
    const body = JSON.stringify({ ...s, learner: learnerKey }); // a beacon can't carry the id as a header
    const url = "/eve/v1/flamingo/session-end";
    // Closing the page: a beacon outlives it. Otherwise a plain (keepalive) request.
    if (closing && navigator.sendBeacon?.(url, new Blob([body], { type: "application/json" }))) return;
    void fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {});
  }
  useEffect(() => {
    const leave = () => {
      const s = session.current;
      endSession(true);
      if (s) startSession(s.topic); // back from the background: talking again is a new session
    };
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, []);

  function reset() {
    endSession();
    round.current++;
    reviewDone.current?.();
    stopSpeaking();
    setSpeaking(false);
    setVoiceWait(false);
    setPracticed([]);
    setPanel("none");
    setDrill(null);
    setFeedback(null);
    agent.newSession();
  }

  /** Practice: skip to another phrase. */
  function skipPhrase() {
    const myRound = ++round.current;
    reviewDone.current?.();
    stopSpeaking();
    setSpeaking(false);
    void nextPhrase().then(async (p) => {
      if (myRound !== round.current) return;
      await say(p);
      await autoListen(myRound);
    });
  }

  /** Shows the weak words and waits: "Siguiente", a restart, or the pace's time untouched (tapping a word keeps it open). */
  function reviewWords(words: string[]) {
    return new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(reviewTimer.current);
        reviewDone.current = null;
        setToReview(null);
        resolve();
      };
      reviewDone.current = finish;
      setToReview(words);
      if (reviewMs) reviewTimer.current = window.setTimeout(finish, reviewMs);
    });
  }

  /** Hands-free: once Flamingo has spoken, open the mic again so the practice never stops. */
  async function autoListen(myRound: number) {
    // Only in Pronunciar, where you repeat a phrase you can see. In a chat you have to think of
    // an answer first: the mic waits for your tap, so nothing records (or times out) while you do.
    if (!practiceRef.current) return;
    if (!handsFreeRef.current || document.hidden || myRound !== round.current || listeningRef.current || starting.current)
      return;
    await new Promise((r) => setTimeout(r, MIC_GAP_MS));
    if (myRound !== round.current || listeningRef.current || starting.current) return;
    await toggleMic();
  }

  /**
   * Tapping Flamingo: it says its line again (the practice phrase, or its last message). It never
   * records: once it's done, the mic opens by itself (hands-free) to let you try again.
   */
  async function replay() {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    const text = practice ? drillRef.current?.phrase : lastFlamingo?.text;
    if (!text || busy || transcribing) return;
    await hearAgain(text);
  }

  /**
   * Hear a line again (the phrase, your own red words, Flamingo's last message): once it's said,
   * the mic opens by itself, like after any line of Flamingo's. You listened to try again.
   */
  async function hearAgain(text: string) {
    const myRound = round.current;
    await say(text);
    if (!passing.current) await autoListen(myRound);
  }

  /**
   * Practice, a miss: no reply from the model and no extra text, so the phrase stays where your
   * eyes are. The colored words show what to fix; tapping them plays the whole phrase in
   * Flamingo's voice, and the mic is yours when you're ready.
   */
  function missPhrase(heard: Heard, attempt: Attempt) {
    const current = drillRef.current;
    if (current) setDrill({ ...current, tries: current.tries + 1 });
    setFeedback(null);
    reportSpeech(heard, attempt);
  }

  /**
   * Practice: 70%+ of the phrase said → a quick cheer and a breath to see your colors. If some words
   * came out badly, they're offered for review first (tap one to hear it and get the tip); the next
   * phrase comes on "Siguiente", or by itself after a few seconds if you don't touch anything.
   */
  async function passPhrase(myRound: number, heard: Heard, attempt: Attempt) {
    const cheer = CHEERS[Math.floor(Math.random() * CHEERS.length)]!;
    setFeedback(cheer);
    reportSpeech(heard, attempt);
    // The cheer stays written, never spoken: you hear only the phrases.
    if (myRound !== round.current) return;
    passing.current = true;
    const weak = [
      ...new Set(attempt.target.split(" ").filter((_, i) => (attempt.marks[i] ?? 0) < 0.7).map(norm).filter(Boolean)),
    ];
    if (weak.length) await reviewWords(weak);
    else await new Promise((r) => setTimeout(r, PASS_PAUSE_MS));
    passing.current = false;
    if (myRound !== round.current) return;
    const next = await nextPhrase();
    if (myRound !== round.current) return;
    await say(next);
    await autoListen(myRound);
  }

  // Hands-free: send when you stop talking, after a pause that fits what you said (turn.ts: longer
  // when the sentence is left hanging); close the mic if you say nothing at all.
  useEffect(() => {
    if (!handsFree || !listening) return;
    const startedAt = performance.now();
    let spoke = false;
    let quietSince = 0;
    // Your voice against the room's own noise (a fan, the street), not against fixed limits.
    const gate = voiceGate();
    const timer = setInterval(() => {
      const now = performance.now();
      const heard = gate.read(level());
      const text = liveAt.current.at > startedAt ? liveAt.current.text.trim() : "";
      const pause = turnPause(text, practice ? (drillRef.current?.phrase ?? true) : false);
      const done = () => {
        clearInterval(timer);
        void toggleMic();
      };
      if (heard === "voice") {
        spoke = true;
        quietSince = 0;
      } else if (heard === "quiet") quietSince ||= now;
      // Words recognized and none new for a while (works without a mic meter, on phones).
      if (text && heard === "quiet" && now - liveAt.current.at > pause) done();
      // Sound all the time (music, people nearby) but no new words for much longer: you're done.
      else if (text && now - liveAt.current.at > pause + 2500) done();
      // A meter but no words yet (slow recognizer): sound, then a long quiet.
      // (In practice the phrase is short and known: a shorter quiet is enough.)
      else if (!text && spoke && quietSince && now - quietSince > (practice ? 1100 : 2600)) done();
      else if (!spoke && !text && now - startedAt > SILENCE_CLOSE_MS) {
        clearInterval(timer);
        listener.current?.cancel();
        setListening(false);
        setLive("");
      }
    }, 100);
    return () => clearInterval(timer);
  }, [listening, handsFree]);

  // The open mic waits for a voice: the meter or the first recognized words tell it's you.
  useEffect(() => {
    setVoiced(false);
    if (!listening) return;
    const startedAt = performance.now();
    const gate = voiceGate();
    const timer = setInterval(() => {
      if (gate.read(level()) === "voice" || liveAt.current.at > startedAt) {
        setVoiced(true);
        clearInterval(timer);
      }
    }, 100);
    return () => clearInterval(timer);
  }, [listening]);

  // The chat popup opens on the latest lines.
  const historyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (panel === "history") historyRef.current?.scrollTo(0, historyRef.current.scrollHeight);
  }, [panel, practiced.length, messages.length]); // open, or something new while open: the latest, at the bottom

  /** Restart the take: drop what the mic has so far and listen again. */
  function redo() {
    listener.current?.cancel();
    listener.current = null;
    setListening(false);
    setLive("");
    void (async () => {
      await new Promise((r) => setTimeout(r, 150));
      if (!listeningRef.current && !starting.current) await toggleMic();
    })();
  }

  /** Tap a colored word: how to say it (neutral Spanish) and hear it. */
  function openTip(word: string) {
    setTip({ word, text: null });
    setPanel("tip");
    fetch("/eve/v1/flamingo/tip", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ word, sentence: lastMine ? cleanText(lastMine.text) : undefined }),
    })
      .then((r) => r.json() as Promise<{ tip: string }>)
      .then((r) => setTip((t) => (t?.word === word ? { word, text: r.tip } : t)))
      .catch(() => setTip((t) => (t?.word === word ? { word, text: "" } : t)));
    void say(word);
  }

  /** When the server's ear last failed: for five minutes after, practice uses the phone's recognizer. */
  const cloudEarDownAt = useRef(0);
  const cloudEarResting = () => Date.now() - cloudEarDownAt.current < 5 * 60_000;

  async function toggleMic() {
    setError(null);
    audioContext();
    // The ref, not the state: "De nuevo" calls this from a render where the mic was still open.
    if (!listeningRef.current) {
      if (starting.current) return;
      // No Whisper here and no speech recognition in this browser (Firefox): say so, don't record.
      if (!voice.stt && !browserSttAvailable()) {
        setError(NO_RECOGNITION);
        return;
      }
      starting.current = true;
      setNote(null);
      stopSpeaking();
      setSpeaking(false);
      setLive("");
      try {
        listener.current = await startListening(
          // Practice on a phone: record the phrase and let the server's model listen to it. The
          // phone's own recognizer guesses other words with a learner's accent and misses the
          // first ones while it starts.
          // Practice: the server's model judges each word (Duolingo-style) wherever it's available.
          practice && voice.sttCloud && !cloudEarResting()
            ? "whisper"
            : practice && literalState().status === "ready"
              ? "literal"
              : activeEngine,
          (text) => {
            setLive(text);
            liveAt.current = { text, at: performance.now() };
          },
          (message) => {
            listener.current = null;
            setListening(false);
            setLive("");
            setError(message || null); // "" = closed after a long silence: nothing to report
          },
        );
        setListening(true);
      } catch (err) {
        // Flamingo started speaking while the mic was opening: its turn first, nothing to report.
        if (!(err instanceof MicYielded)) setError(String((err as Error).message ?? err));
      } finally {
        starting.current = false;
      }
      return;
    }
    const myRound = round.current;
    setListening(false);
    setTranscribing(true);
    try {
      // Chatting: send the instant transcript now, Whisper colors it in when ready.
      // Practicing a phrase: wait for Whisper's per-word scores (English only, so it's faster).
      const heard = await listener.current?.stop(target ? { language: learning, target } : { fast: !review });
      if (!heard) {
        setNote(tr("No te escuché bien. Toca el micrófono y repítelo."));
        return;
      }
      if (heard.words?.length) saveScores(heard.text, heard.words);
      if (heard.scoring) {
        const sent = heard.text;
        pending.add(sent);
        void heard.scoring.then((scored) => {
          pending.delete(sent);
          setScored((n) => n + 1);
          if (!scored || scored.language !== "en" || !scored.words?.length) return;
          saveScores(sent, scored.words);
          setScored((n) => n + 1);
          reportSpeech(scored, undefined, true);
        });
      }
      if (review) {
        setDraft(heard.text);
        setPanel("type");
        return;
      }
      // Safety net: if what we heard is mostly Flamingo's own last line, it was the speaker, not you.
      if (!target && lastFlamingo && isEcho(lastFlamingo.text, heard.text)) {
        setNote(tr("Me escuché a mí mismo. Dilo de nuevo (mejor con auriculares)."));
        return;
      }
      const attempt = target ? compare(target, heard, learning) : undefined;
      if (attempt) saveAttempt(heard.text, attempt);
      if (practice && attempt) {
        if (session.current) session.current.turns++;
        setPracticeAttempt(attempt);
        const phrase = target!;
        setPracticed((list) => [...list.filter((p) => p.phrase !== phrase), { phrase, attempt }].slice(-HISTORY_MAX));
        if (attempt.score >= PASS) void passPhrase(myRound, heard, attempt);
        else missPhrase(heard, attempt);
        return;
      }
      await send(withNotes(heard, attempt));
    } catch (err) {
      // The server's ear didn't answer (the free model is overloaded): practice goes on with the
      // phone's own recognizer for a while, and the mic opens again so the learner just repeats.
      if (practice && voice.sttCloud && !cloudEarResting()) {
        cloudEarDownAt.current = Date.now();
        setNote(tr("El oído preciso está ocupado: sigo con el del teléfono. Dila otra vez."));
        void (async () => {
          await new Promise((r) => setTimeout(r, 400));
          if (myRound === round.current && !listeningRef.current && !starting.current) await toggleMic();
        })();
      } else setError(String((err as Error).message ?? err));
    } finally {
      setTranscribing(false);
      setLive("");
    }
  }

  // Hold the space bar to talk (desktop).
  useEffect(() => {
    const typing = () => ["INPUT", "SELECT"].includes(document.activeElement?.tagName ?? "");
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !e.repeat && !typing() && !listening && started && !busy) {
        e.preventDefault();
        void toggleMic();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space" && !typing() && listening) {
        e.preventDefault();
        void toggleMic();
      }
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  });

  const settingsSheet = (
    <div className="sheet settings">
      <h3 className="settings-title">{tr("🔊 Sonido")}</h3>
      <label className="toggle">
        <input type="checkbox" checked={voiceOn} onChange={(e) => setVoiceOn(e.target.checked)} />
        {tr("Flamingo habla en voz alta")}
      </label>
      <div className="seg" role="group" aria-label={tr("Tipo de voz")}>
        <button
          type="button"
          aria-pressed={sound.quality === "natural"}
          onClick={() => {
            setSound({ quality: "natural" });
            warmUpVoice();
          }}
        >
          {tr("Natural")}
        </button>
        <button type="button" aria-pressed={sound.quality === "fast"} onClick={() => setSound({ quality: "fast" })}>
          {tr("Rápida")}
        </button>
      </div>
      <p className="settings-hint">
        {sound.quality === "natural"
          ? tr("Voz de estudio (Kokoro). La genera el servidor: gratis, y tu celular solo recibe el audio.")
          : tr("La voz de tu dispositivo: no usa internet para hablar, pero suena más robótica.")}
      </p>
      <label>
        {tr("Voz")}
        <select value={sound.voice} onChange={(e) => setSound({ voice: e.target.value as (typeof VOICES)[number]["id"] })}>
          {VOICES.map((v) => (
            <option key={v.id} value={v.id}>
              {v.label}
            </option>
          ))}
        </select>
      </label>
      <div className="seg" role="group" aria-label={tr("Velocidad")}>
        {SPEEDS.map((sp) => (
          <button key={sp.value} type="button" aria-pressed={sound.speed === sp.value} onClick={() => setSound({ speed: sp.value })}>
            {sp.label}
          </button>
        ))}
      </div>
      <label>
        {tr("Volumen")}
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={sound.volume}
          onChange={(e) => setSound({ volume: Number(e.target.value) })}
          aria-valuetext={`${Math.round(sound.volume * 100)}%`}
        />
        <span className="settings-value">{Math.round(sound.volume * 100)}%</span>
      </label>
      <button
        type="button"
        className="try-voice"
        disabled={!voiceOn}
        onClick={() => {
          audioContext(); // unlock audio on this tap
          void say("Hi! This is how I sound. Ready to practice?");
        }}
      >
        <SpeakerIcon /> {tr("Probar la voz")}
      </button>

      <h3 className="settings-title">{tr("🎙️ Micrófono")}</h3>
      <label>
        <select value={activeEngine} onChange={(e) => setEngine(e.target.value as Engine)} disabled={listening}>
          <option value="whisper" disabled={!voice.stt}>
            {tr("Whisper · en esta PC · revisa la pronunciación")}
          </option>
          <option value="browser" disabled={!browserSttAvailable()}>
            {tr("Del navegador · texto en vivo")}
          </option>
        </select>
      </label>
      <label className="toggle">
        <input type="checkbox" checked={handsFree} onChange={(e) => setHandsFree(e.target.checked)} />
        {tr("Manos libres: envía cuando dejas de hablar (en Pronunciar, el micrófono también se abre solo)")}
      </label>
      <label className="toggle">
        <input type="checkbox" checked={review} onChange={(e) => setReview(e.target.checked)} />
        {tr("Revisar antes de enviar")}
      </label>

      <h3 className="settings-title">{tr("🎨 Tema")}</h3>
      <div className="seg" role="group" aria-label={tr("Tema")}>
        {(["light", "dark", "auto"] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={theme === t}
            onClick={() => {
              setTheme(t);
              setThemeState(t);
            }}
          >
            {tr(t === "light" ? "Claro" : t === "dark" ? "Oscuro" : "Automático")}
          </button>
        ))}
      </div>
      <h3 className="settings-title">{tr("⏱️ Ritmo")}</h3>
      <div className="seg" role="group" aria-label={tr("Ritmo")}>
        {(Object.keys(PACES) as Pace[]).map((p) => (
          <button key={p} type="button" aria-pressed={pace === p} onClick={() => setPace(p)}>
            {PACES[p].label}
          </button>
        ))}
      </div>
      <p className="settings-hint">{(PACES[pace] ?? PACES.calm).hint}</p>
      <Account title={tr("👤 Cuenta")} />
      {/* This device's key to its own progress: shown so it can be quoted when asking for help. */}
      <button
        type="button"
        className="device-id"
        title={tr("Copiar")}
        onClick={() => void navigator.clipboard?.writeText(learnerKey).then(() => setNote(tr("ID copiado")), () => {})}
      >
        {tr("ID de este dispositivo:")} <code>{learnerKey}</code>
      </button>
    </div>
  );

  if (!started) {
    return (
      <section className="stage start">
        <LeavesArt className="deco deco-leaves-l" />
        <LeavesArt className="deco deco-leaves-r" />
        <CapybaraArt className="deco deco-capy" />
        <p className="tap">{tr("Elige un tema y haz clic en Flamingo")}</p>
        {/* The swap: learn English (hablas español), or the other way round. Each side keeps its
            own progress and memory; switching reloads the app clean. (No flag emoji: Windows shows
            them as letters.) */}
        <div className="learn-swap" role="group" aria-label={tr("Idioma que quieres aprender")}>
          <button type="button" aria-pressed={learning === "en"} onClick={() => switchLearning("en")}>
            I'm learning English
          </button>
          <span aria-hidden="true">⇄</span>
          <button type="button" aria-pressed={learning === "es"} onClick={() => switchLearning("es")}>
            Aprendo español
          </button>
        </div>
        <Orb mode="idle" synthetic={false} onClick={() => begin()} label="Start talking with Flamingo" hint />
        <div className="topics" aria-label={tr("Temas")}>
          {TOPICS.map((t) => (
            <button
              key={t.id || "free"}
              className={`topic ${t.tint} ${topic === t.id ? "on" : ""}`}
              aria-pressed={topic === t.id}
              title={topic === t.id ? tr("Tema elegido: toca a Flamingo para empezar") : undefined}
              // Picking a topic only selects it (★); tapping Flamingo starts the conversation.
              onClick={() => setTopic(t.id)}
            >
              <span className="topic-emoji">{t.emoji}</span>
              <small>{t.label}</small>
            </button>
          ))}
        </div>
        {/* The secondary actions, as one group under the topics. */}
        <div className="start-actions">
          <button
            className={`start-settings ${panel === "settings" ? "on" : ""}`}
            aria-expanded={panel === "settings"}
            onClick={() => setPanel(panel === "settings" ? "none" : "settings")}
          >
            <SlidersIcon /> {tr("Sonido y ajustes")}
          </button>
          {install && (
            <button className="start-settings install" onClick={() => void install()}>
              {tr("📲 Instalar app")}
            </button>
          )}
          <Account />
        </div>
        {panel === "settings" && <div className="scrim" onClick={() => setPanel("none")} aria-hidden="true" />}
        {panel === "settings" && settingsSheet}
      </section>
    );
  }

  // While the attempt is being judged, say so (a few seconds on the server): never a silent "…".
  const myText =
    mode === "listening" ? live || "…" : mode === "transcribing" ? live || (practice ? tr("Revisando cómo sonó…") : "…") : "";
  const myAttempt = lastMine ? attempts.get(cleanText(lastMine.text)) : undefined;
  // In practice, show your attempt only while it's about the phrase on screen.
  const attemptOnPhrase =
    !!practiceAttempt &&
    !!drill &&
    practiceAttempt.target === phraseWords(drill.phrase).join(" ");

  return (
    <section className={`stage ${toReview ? "reviewing" : ""}`}>
      <LeavesArt className="deco deco-leaves-l" />
      <LeavesArt className="deco deco-leaves-r" />

      <button
        className="topic-badge"
        title={tr("Cambiar de tema")}
        onClick={() => {
          reset();
          setSessionTopic("");
          setInSession(false);
        }}
      >
        {TOPICS.find((t) => t.id === sessionTopic)?.emoji} {TOPICS.find((t) => t.id === sessionTopic)?.label} ▾
      </button>
      {practice ? (
        <div className="practice" aria-live="polite">
          <span className="practice-label">{tr("🎯 Di esta frase en voz alta")}</span>
          {/* Computers only (phones don't load the literal ear). Its line is always there, empty
              when there's nothing to say: the phrase never jumps. */}
          {!isMobile && (
            <span className="literal-status">
              {literal.status === "loading" ? `${tr("Preparando el oído preciso…")} ${Math.round(literal.progress * 100)}%` : "\u00a0"}
            </span>
          )}
          {drill ? (
            <span key={drill.phrase} className="phrase fade">
              {drill.meaning && <span className="meaning">{drill.meaning}</span>}
              <Translatable text={drill.phrase} open={showTr} onToggle={setShowTr} />
              <button className="replay" title={tr("Escuchar la frase")} onClick={() => void hearAgain(drill.phrase)}>
                <SpeakerIcon />
              </button>
            </span>
          ) : (
            <span className="phrase">
              <span className="dots"><i /><i /><i /></span>
            </span>
          )}
          <span className="coach-note">
            {mode === "thinking" || voiceWait ? <span className="dots"><i /><i /><i /></span> : feedback ?? ""}
          </span>
          {toReview && (
            <div className="review fade">
              <span className="review-label">{tr("Repasa antes de seguir")}</span>
              <div className="review-words">
                {toReview.map((w) => (
                  <button
                    key={w}
                    className="review-word"
                    onClick={() => {
                      clearTimeout(reviewTimer.current); // you're reviewing: wait for "Siguiente"
                      void say(w);
                    }}
                  >
                    <SpeakerIcon />
                    {w}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
      <div className={`caption flamingo-line ${lineSize(lastFlamingo?.text)}`} aria-live="polite">
        {mode === "thinking" ? (
          <span className="dots"><i /><i /><i /></span>
        ) : (
          lastFlamingo && (
            <span key={lastFlamingo.id} className="fade">
              {target ? (
                <>
                  <span className="coach-note">{lastFlamingo.text.replace(PHRASE_RE, "").trim()}</span>
                  <span className="phrase">
                    <Translatable text={target} open={showTr} onToggle={setShowTr} />
                  </span>
                </>
              ) : (
                <Translatable text={lastFlamingo.text} open={showTr} onToggle={setShowTr} />
              )}
            </span>
          )
        )}
        {lastFlamingo && mode !== "thinking" && (
          <button className="replay" title={tr("Escuchar de nuevo")} onClick={() => void hearAgain(lastFlamingo.text)}>
            <SpeakerIcon />
          </button>
        )}
      </div>
      )}

      <Orb
        mode={mode}
        synthetic={speaking === "synthetic"}
        waiting={voiceWait && (mode === "idle" || mode === "thinking")}
        onClick={() => void replay()}
        label={mode === "speaking" ? tr("Callar a Flamingo") : tr("Escuchar a Flamingo de nuevo")}
      />

      <div className={`caption my-line ${mode === "listening" ? "live" : ""} ${mode === "transcribing" ? "pending" : ""}`}>
        {mode === "listening" && !live ? (
          <span className="listen-wait">
            <span className={`listen-dot ${voiced ? "on" : ""}`} aria-hidden />
            {voiced ? tr("Te escucho…") : tr("Habla cuando quieras")}
            <button type="button" className="redo" onClick={redo} title={tr("Empezar de nuevo")}>
              {tr("↺ De nuevo")}
            </button>
          </span>
        ) : mode === "listening" || mode === "transcribing" ? (
          <span className="live-text">
            {myText}
            {mode === "listening" && (
              <button type="button" className="redo" onClick={redo} title={tr("Empezar de nuevo")}>
                ↺
              </button>
            )}
          </span>
        ) : practice ? (
          attemptOnPhrase ? (
            <span key={practiceAttempt!.target + practiceAttempt!.score} className="fade">
              {/* tap any word (the red ones!) to hear the whole phrase again */}
              <AttemptView attempt={practiceAttempt!} onWord={() => void hearAgain(drill!.phrase)} />
              {practiceAttempt!.score < PASS && mode === "idle" && (
                <span className="hint retry-hint">{tr("🔊 Toca a Flamingo para oírla otra vez")}</span>
              )}
            </span>
          ) : (
            <span className="hint">{tr("Toca el micrófono y dila 🎤")}</span>
          )
        ) : !lastMine ? (
          // Your first turn in a chat: the mic is yours when you're ready.
          mode === "idle" && lastFlamingo && <span className="hint">{tr("Toca el micrófono para responder 🎤")}</span>
        ) : (
          lastMine && (
            <span key={lastMine.id} className="fade">
              {myAttempt ? (
                // translations on: what you said, in Spanish, under the colored words (always, like Flamingo's line)
                <Translatable text={lastMine.text} open={showTr} onToggle={setShowTr}>
                  <AttemptView attempt={myAttempt} onWord={() => void hearAgain(myAttempt.target)} />
                </Translatable>
              ) : (
                <>
                  <Clarity text={lastMine.text} />
                  <Translatable text={lastMine.text} open={showTr} onToggle={setShowTr}>
                    <LearnerText text={lastMine.text} onWord={() => void hearAgain(cleanText(lastMine.text))} />
                  </Translatable>
                </>
              )}
            </span>
          )
        )}
      </div>

      {slow && busy && (
        <div className="slow-note">
          {tr("🦩 Flamingo está tardando más de lo normal…")}
          <button onClick={() => void retryTurn()}>{tr("Reintentar ↻")}</button>
        </div>
      )}
      {/* Notes and errors float above the dock: they never push the screen around, and the dock
          never covers them. */}
      <div className="toasts">
      {note && (
        <div className="soft-note" role="status" onClick={() => setNote(null)}>
          <span aria-hidden>🦩</span> {note}
        </div>
      )}
      {error && (
        <div className="error" role="alert" onClick={() => setError(null)}>
          {error}
        </div>
      )}
      {agent.error && <div className="error" role="alert">{String(agent.error.message ?? agent.error)}</div>}
      </div>

      <div className="dock">
        <button className={`icon t-chat ${panel === "history" ? "on" : ""}`} onClick={() => setPanel(panel === "history" ? "none" : "history")}>
          <ChatIcon />
          <small>{tr("Chat")}</small>
        </button>
        {practice ? (
          <button
            className="icon t-gold next"
            onClick={() => (toReview ? reviewDone.current?.() : skipPhrase())}
            disabled={transcribing}
            title={toReview ? tr("Seguir a la próxima frase") : tr("Otra frase")}
          >
            <SkipIcon />
            <small>{tr("Siguiente")}</small>
          </button>
        ) : (
          <button
            className="icon t-gold next"
            onClick={goNext}
            disabled={busy || agent.status === "resuming" || !lastFlamingo}
            style={{ ["--left" as string]: String(nextLeft / NEXT_MS) }}
            title={tr("Ver la solución y pasar al siguiente ejercicio")}
            aria-label={nextMs === null ? tr("Siguiente: solución y otro ejercicio") : `${tr("Siguiente: solución y otro ejercicio")} (${Math.ceil(nextLeft / 1000)} s)`}
          >
            <span className="ico-wrap">
              <SkipIcon />
              {nextMs !== null && (
                <span className={`next-clock ${clockRuns ? "" : "paused"}`} aria-hidden>
                  {nextLeft >= 60_000 ? `${Math.ceil(nextLeft / 60_000)}m` : Math.ceil(nextLeft / 1000)}
                </span>
              )}
            </span>
            <small>{tr("Siguiente")}</small>
          </button>
        )}
        <button
          className={`mic ${listening ? "on" : ""}`}
          disabled={transcribing || busy || agent.status === "resuming"}
          onClick={() => void toggleMic()}
          title={listening ? "Stop and send" : "Talk (or hold Space)"}
        >
          {listening ? <StopIcon /> : <MicIcon />}
        </button>
        <button className={`icon t-lilac ${panel === "settings" ? "on" : ""}`} onClick={() => setPanel(panel === "settings" ? "none" : "settings")}>
          <SlidersIcon />
          <small>{tr("Ajustes")}</small>
        </button>
        <button
          className="icon t-pink"
          onClick={() => {
            // Start over right away, same topic (change topic from the badge at the top).
            const again = sessionTopic;
            reset();
            begin(again);
          }}
        >
          <RestartIcon />
          <small>{tr("Nueva")}</small>
        </button>
      </div>

      {/* Panels are popups: they float over the screen and nothing under them moves. */}
      {panel !== "none" && <div className="scrim" onClick={() => setPanel("none")} aria-hidden="true" />}
      {panel === "type" && (
        <form
          className="sheet"
          onSubmit={(e) => {
            e.preventDefault();
            void send(draft);
            setDraft("");
            setPanel("none");
          }}
        >
          <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={learning === "es" ? "Escribe en español…" : "Type in English…"} />
          <button className="send" type="submit">➤</button>
        </form>
      )}

      {panel === "history" && (
        <div className="sheet history" ref={historyRef}>
          {topicChat && (
            <button className="start-settings type-here" onClick={() => setPanel("type")}>
              <TypeIcon className="ico tiny" /> {tr("Escribir")}
            </button>
          )}
          {practice ? (
            // Pronunciar: the phrases you've tried, each with its colors, score and a button to hear it.
            practiced.length === 0 ? (
              <p className="muted history-empty">{tr("Aquí verás las frases que practiques, para oírlas de nuevo.")}</p>
            ) : (
              practiced.map(({ phrase, attempt }) => (
                <div key={phrase} className="bubble practiced">
                  <AttemptView attempt={attempt} onWord={() => void say(phrase)} />
                  <button className="replay" title={tr("Escuchar la frase")} aria-label={`${tr("Escuchar")}: ${phrase}`} onClick={() => void say(phrase)}>
                    <SpeakerIcon />
                  </button>
                </div>
              ))
            )
          ) : (
            messages.length === 0 && <p className="muted history-empty">{tr("Aquí verás lo que hablen.")}</p>
          )}
          {messages.slice(-HISTORY_MAX).map((m) => (
            <div key={m.id} className={`bubble ${m.role}`}>
              {m.role === "user" ? (
                <Translatable text={m.text}>
                  <LearnerText text={m.text} onWord={openTip} />
                </Translatable>
              ) : (
                <Translatable text={m.text} />
              )}
            </div>
          ))}
        </div>
      )}

      {panel === "tip" && tip && (
        <div className="sheet tip">
          <button className="tip-word" onClick={() => void say(tip.word)} title="Listen">
            <SpeakerIcon /> {tip.word}
          </button>
          <p className={tip.text ? "fade" : "muted"}>{tip.text ?? "…"}</p>
          <button className="tip-close" onClick={() => setPanel("none")} aria-label="Close">
            ✕
          </button>
        </div>
      )}

      {panel === "settings" && settingsSheet}
    </section>
  );
}
