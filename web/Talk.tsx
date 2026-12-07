import { useEffect, useRef, useState, type ReactNode } from "react";
import { useEveAgent } from "eve/react";
import { CapybaraArt, FlamingoArt, LagoonArt, LeavesArt } from "./art";
import { ChatIcon, MicIcon, RestartIcon, SkipIcon, SlidersIcon, SpeakerIcon, StopIcon, TypeIcon } from "./icons";
import { audioContext, level } from "./meter";
import {
  browserSttAvailable,
  getVoiceStatus,
  speak,
  startListening,
  stopSpeaking,
  type Engine,
  type Heard,
  type Listener,
  type VoiceStatus,
  type WordScore,
} from "./voice";

type Part = { type: string; text?: string; id?: string };
type Msg = { id: string; role: string; parts: Part[] };
type Mode = "idle" | "listening" | "transcribing" | "thinking" | "speaking";

// Hidden notes for the agent (must match agent/lib/markers.ts).
const START_RE = /^\[start(?::\s*[\w-]+)?\]$/;
const SPANISH_NOTE = /\n*\[I said this in Spanish[\s\S]*?\]/g;
const SPEECH_CHECK = /\n*\[Speech check:([^\]]*)\]/;
const cleanText = (text: string) => text.replace(SPEECH_CHECK, "").replace(SPANISH_NOTE, "").trim();

/** Practice scenarios. Each one matches a skill in agent/skills/. */
const TOPICS = [
  { id: "", emoji: "🎲", label: "Libre" },
  { id: "pronunciation", emoji: "🎯", label: "Pronunciar" },
  { id: "small-talk", emoji: "☕", label: "Charla" },
  { id: "work", emoji: "💼", label: "Trabajo" },
  { id: "travel", emoji: "✈️", label: "Viajes" },
  { id: "restaurant", emoji: "🍽️", label: "Comida" },
];

/** In pronunciation practice Flamingo ends with `Say: "…"`: the phrase to repeat. */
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
const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}'-]/gu, "");
const grade = (p: number) => (p >= 0.8 ? "good" : p >= 0.55 ? "ok" : "bad");

/** How a spoken attempt matched the target phrase: per target word, its score or null if missed. */
type Attempt = { target: string; marks: (number | null)[]; score: number };
const ATTEMPTS_KEY = "flamingo.attempts";
const attempts = new Map<string, Attempt>(JSON.parse(localStorage.getItem(ATTEMPTS_KEY) ?? "[]"));
function saveAttempt(text: string, attempt: Attempt) {
  attempts.set(text.trim(), attempt);
  localStorage.setItem(ATTEMPTS_KEY, JSON.stringify([...attempts].slice(-60)));
}

function compare(target: string, heard: Heard): Attempt {
  const t = target.split(/\s+/).filter((x) => norm(x));
  const h: WordScore[] = heard.words?.length
    ? heard.words
    : heard.text.split(/\s+/).map((word) => ({ word, probability: heard.clarity ?? 0.85 }));
  const tn = t.map(norm);
  const hn = h.map((w) => norm(w.word));
  // Longest common subsequence: which target words were actually said, in order.
  const L = Array.from({ length: tn.length + 1 }, () => new Array<number>(hn.length + 1).fill(0));
  for (let i = tn.length - 1; i >= 0; i--)
    for (let j = hn.length - 1; j >= 0; j--)
      L[i]![j] = tn[i] === hn[j] ? 1 + L[i + 1]![j + 1]! : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  const marks: (number | null)[] = new Array(tn.length).fill(null);
  for (let i = 0, j = 0; i < tn.length && j < hn.length; ) {
    if (tn[i] === hn[j]) marks[i++] = h[j++]!.probability;
    else if (L[i + 1]![j]! >= L[i]![j + 1]!) i++;
    else j++;
  }
  const score = marks.reduce<number>((a, p) => a + (p ?? 0), 0) / Math.max(1, tn.length);
  return { target: t.join(" "), marks, score };
}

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

function translate(text: string) {
  if (!translations.has(text))
    translations.set(
      text,
      fetch("/eve/v1/flamingo/translate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      })
        .then((r) => r.json() as Promise<{ translation: string }>)
        .then((r) => r.translation)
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
  const clean = cleanText(text);
  useEffect(() => {
    setEs(null);
    if (open) void translate(clean).then(setEs);
  }, [clean, open]);
  return (
    <span className="translatable">
      {children ?? clean}
      <button
        className={`tr-toggle ${open ? "open" : ""}`}
        title={open ? "Ocultar traducción" : "Ver traducción"}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          (onToggle ?? setLocal)(!open);
        }}
      >
        ▸
      </button>
      <span className={`tr-text ${open ? "show" : ""}`}>{open ? (es ?? "…") : ""}</span>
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
function Orb({ mode, synthetic, onClick, label }: { mode: Mode; synthetic: boolean; onClick: () => void; label: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let raf = 0;
    let smooth = 0;
    const tick = () => {
      const live = mode === "listening" || (mode === "speaking" && !synthetic) ? level() : 0;
      smooth = smooth * 0.7 + live * 0.3;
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
    <button ref={ref} className={`orb ${mode} ${synthetic ? "synthetic" : ""}`} onClick={onClick} aria-label={label}>
      <span className="ring r3" />
      <span className="ring r2" />
      <span className="ring r1" />
      <span className="core">
        <LagoonArt className="orb-scene" />
        <FlamingoArt className={`orb-flamingo ${act}`} inWater />
      </span>
    </button>
  );
}

export function Talk({ active = true }: { active?: boolean }) {
  const agent = useEveAgent({ prewarm: true });
  const [voice, setVoice] = useState<VoiceStatus>({ stt: false, tts: false });
  const [voiceOn, setVoiceOn] = useSetting("voiceOn", true);
  const [engine, setEngine] = useSetting<Engine>("engine", "whisper");
  const [review, setReview] = useSetting("review", false);
  const [handsFree, setHandsFree] = useSetting("handsFree", true);
  const handsFreeRef = useRef(handsFree);
  handsFreeRef.current = handsFree && active;
  const [showTr, setShowTr] = useSetting("showTranslation", false);
  const [topic, setTopic] = useSetting("topic", "");
  const [sessionTopic, setSessionTopic] = useState("");
  const [drill, setDrill] = useState<{ phrase: string; meaning?: string; tries: number } | null>(null);
  const drillRef = useRef(drill);
  drillRef.current = drill;
  const lastScore = useRef<number | null>(null);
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
  const [draft, setDraft] = useState("");
  const listener = useRef<Listener | null>(null);
  const listeningRef = useRef(false);
  listeningRef.current = listening;
  const prevStatus = useRef(agent.status);

  const messages = (agent.messages as unknown as Msg[])
    .map((m) => ({ ...m, text: textOf(m) }))
    .filter((m) => m.text && !START_RE.test(m.text));
  const busy = agent.status === "busy";
  const started = messages.length > 0 || busy || sessionTopic === "pronunciation";
  const lastFlamingo = [...messages].reverse().find((m) => m.role === "assistant");
  const lastMine = [...messages].reverse().find((m) => m.role === "user");
  // Pronunciation practice: the app picks each phrase; in chat, Flamingo may ask with Say: "…".
  const practice = sessionTopic === "pronunciation";
  const target = practice ? drill?.phrase : lastFlamingo ? PHRASE_RE.exec(lastFlamingo.text)?.[1]?.trim() : undefined;
  const activeEngine: Engine = engine === "whisper" && !voice.stt && browserSttAvailable() ? "browser" : engine;

  const mode: Mode = listening
    ? "listening"
    : transcribing
      ? "transcribing"
      : busy
        ? "thinking"
        : speaking
          ? "speaking"
          : "idle";

  useEffect(() => {
    getVoiceStatus().then(setVoice);
  }, []);

  // Prefetch the translation of each new Flamingo line so the ▸ opens instantly.
  useEffect(() => {
    // Only when translations are open: otherwise it would compete with the next reply for the model.
    if (showTr && lastFlamingo && agent.status === "idle") void translate(lastFlamingo.text);
  }, [lastFlamingo?.text, agent.status, showTr]);

  async function say(text: string) {
    if (!voiceOn) return;
    await speak(text, voice.tts, (metered) => setSpeaking(metered ? "metered" : "synthetic"));
    setSpeaking(false);
  }

  async function nextPhrase() {
    const r = (await fetch("/eve/v1/flamingo/phrase", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ recent: recentPhrases.current.slice(-25) }),
    }).then((res) => res.json())) as { text: string; meaning?: string };
    recentPhrases.current.push(r.text);
    setDrill({ phrase: r.text, meaning: r.meaning, tries: 0 });
    setFeedback(null);
    return r.text;
  }

  /** After Flamingo's feedback: a new phrase if it went well (or after 2 retries), else the same one. */
  async function advanceDrill(myRound: number) {
    if (myRound !== round.current) return;
    const score = lastScore.current;
    lastScore.current = null;
    const current = drillRef.current;
    if (!current || score === null || score >= 0.85 || current.tries >= 2) {
      const next = await nextPhrase();
      if (myRound === round.current) await say(next);
    } else {
      setDrill({ ...current, tries: current.tries + 1 });
      await say(current.phrase);
    }
  }

  // When Flamingo finishes a reply, read it aloud (and in practice, serve the next phrase).
  useEffect(() => {
    if (prevStatus.current === "busy" && agent.status === "idle" && lastFlamingo) {
      const myRound = round.current;
      void (async () => {
        if (practice) setFeedback(lastFlamingo.text);
        await say(lastFlamingo.text);
        if (practice) await advanceDrill(myRound);
        await autoListen(myRound);
      })();
    }
    prevStatus.current = agent.status;
  }, [agent.status]);

  async function send(text: string) {
    if (!text.trim() || agent.status === "resuming") return;
    setError(null);
    try {
      await agent.send(text.trim());
    } catch (err) {
      // A session that crashed or ended can't take more turns: start a fresh one and resend.
      if (!/no longer active|SessionNotActive/i.test(`${(err as Error).name} ${(err as Error).message}`)) {
        setError(String((err as Error).message ?? err));
        return;
      }
      agent.newSession();
      await agent.send(text.trim()).catch((e: Error) => setError(e.message));
    }
  }

  function begin(chosen = topic) {
    audioContext(); // unlock audio on this tap so Flamingo can speak
    const myRound = ++round.current;
    setSessionTopic(chosen);
    setDrill(null);
    setFeedback(null);
    lastScore.current = null;
    // Pronunciation practice starts right away with a phrase: no greeting to wait for.
    if (chosen === "pronunciation")
      void nextPhrase().then(async (p) => {
        if (myRound !== round.current) return;
        await say(p);
        await autoListen(myRound);
      });
    else void send(chosen ? `[start: ${chosen}]` : "[start]");
  }

  /** Stop everything from the current round (voice, pending steps) and clear the chat. */
  function reset() {
    round.current++;
    stopSpeaking();
    setSpeaking(false);
    setPanel("none");
    setDrill(null);
    setFeedback(null);
    lastScore.current = null;
    agent.newSession();
  }

  /** Practice: skip to another phrase. */
  function skipPhrase() {
    const myRound = ++round.current;
    stopSpeaking();
    setSpeaking(false);
    lastScore.current = null;
    void nextPhrase().then(async (p) => {
      if (myRound !== round.current) return;
      await say(p);
      await autoListen(myRound);
    });
  }

  /** Hands-free: once Flamingo has spoken, open the mic again so the practice never stops. */
  async function autoListen(myRound: number) {
    if (!handsFreeRef.current || document.hidden || myRound !== round.current || listeningRef.current) return;
    await toggleMic();
  }

  // Hands-free: send when you stop talking (~1.3 s of quiet); close the mic if you say nothing.
  useEffect(() => {
    if (!handsFree || !listening) return;
    const startedAt = performance.now();
    let spoke = false;
    let quietSince = 0;
    const timer = setInterval(() => {
      const now = performance.now();
      const l = level();
      if (l > 0.15) {
        spoke = true;
        quietSince = 0;
      } else if (spoke && l < 0.07) {
        quietSince ||= now;
        if (now - quietSince > 1300) {
          clearInterval(timer);
          void toggleMic();
        }
      } else if (!spoke && now - startedAt > 15000) {
        clearInterval(timer);
        listener.current?.cancel();
        setListening(false);
        setLive("");
      }
    }, 80);
    return () => clearInterval(timer);
  }, [listening, handsFree]);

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

  async function toggleMic() {
    setError(null);
    audioContext();
    if (!listening) {
      stopSpeaking();
      setSpeaking(false);
      setLive("");
      try {
        listener.current = await startListening(activeEngine, setLive);
        setListening(true);
      } catch (err) {
        setError(String((err as Error).message ?? err));
      }
      return;
    }
    setListening(false);
    setTranscribing(true);
    try {
      // Chatting: send the instant transcript now, Whisper colors it in when ready.
      // Practicing a phrase: wait for Whisper's per-word scores (English only, so it's faster).
      const heard = await listener.current?.stop(target ? { language: "en" } : { fast: !review });
      if (!heard) {
        setError("I didn't catch that. Try again?");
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
          void fetch("/eve/v1/flamingo/speech-score", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ clarity: scored.clarity, unclear: scored.unclear?.map((u) => u.word) ?? [] }),
          }).catch(() => {});
        });
      }
      if (review) {
        setDraft(heard.text);
        setPanel("type");
        return;
      }
      const attempt = target ? compare(target, heard) : undefined;
      if (attempt) lastScore.current = attempt.score;
      if (attempt) saveAttempt(heard.text, attempt);
      await send(withNotes(heard, attempt));
    } catch (err) {
      setError(String((err as Error).message ?? err));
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

  if (!started) {
    return (
      <section className="stage start">
        <LeavesArt className="deco deco-leaves-l" />
        <LeavesArt className="deco deco-leaves-r" />
        <CapybaraArt className="deco deco-capy" />
        <Orb mode="idle" synthetic={false} onClick={() => begin()} label="Start talking with Flamingo" />
        <p className="tap">Tap Flamingo</p>
        <div className="topics" role="radiogroup" aria-label="Topic">
          {TOPICS.map((t) => (
            <button
              key={t.id || "free"}
              role="radio"
              aria-checked={topic === t.id}
              className={`topic ${topic === t.id ? "on" : ""}`}
              onClick={() => setTopic(t.id)}
            >
              <span>{t.emoji}</span>
              {t.label}
            </button>
          ))}
        </div>
      </section>
    );
  }

  const myText = mode === "listening" || mode === "transcribing" ? live || "…" : "";
  const myAttempt = lastMine ? attempts.get(cleanText(lastMine.text)) : undefined;
  // In practice, show your attempt only while it's about the phrase on screen.
  const attemptOnPhrase =
    !!myAttempt && !!drill && myAttempt.target === drill.phrase.split(/\s+/).filter((x) => norm(x)).join(" ");

  return (
    <section className="stage">
      <LeavesArt className="deco deco-leaves-l" />
      <LeavesArt className="deco deco-leaves-r" />

      {sessionTopic && (
        <button
          className="topic-badge"
          title="Cambiar de tema"
          onClick={() => {
            reset();
            setSessionTopic("");
          }}
        >
          {TOPICS.find((t) => t.id === sessionTopic)?.emoji} {TOPICS.find((t) => t.id === sessionTopic)?.label} ▾
        </button>
      )}
      {practice ? (
        <div className="practice" aria-live="polite">
          <span className="practice-label">🎯 Di esta frase en voz alta</span>
          {drill ? (
            <span key={drill.phrase} className="phrase fade">
              {drill.meaning && <span className="meaning">{drill.meaning}</span>}
              <Translatable text={drill.phrase} open={showTr} onToggle={setShowTr} />
              <button className="replay" title="Escuchar la frase" onClick={() => void say(drill.phrase)}>
                <SpeakerIcon />
              </button>
            </span>
          ) : (
            <span className="phrase">
              <span className="dots"><i /><i /><i /></span>
            </span>
          )}
          <span className="coach-note">
            {mode === "thinking" ? <span className="dots"><i /><i /><i /></span> : feedback ?? ""}
          </span>
        </div>
      ) : (
      <div className="caption flamingo-line" aria-live="polite">
        {mode === "thinking" ? (
          <span className="dots"><i /><i /><i /></span>
        ) : (
          lastFlamingo && (
            <span key={lastFlamingo.id} className="fade">
              {target ? (
                <>
                  <span className="coach-note">{lastFlamingo.text.replace(PHRASE_RE, "").trim()}</span>
                  <span className="phrase">
                    {practice && drill?.meaning && <span className="meaning">{drill.meaning}</span>}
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
          <button className="replay" title="Escuchar de nuevo" onClick={() => void say(lastFlamingo.text)}>
            <SpeakerIcon />
          </button>
        )}
      </div>
      )}

      <Orb
        mode={mode}
        synthetic={speaking === "synthetic"}
        onClick={() => (mode === "speaking" ? (stopSpeaking(), setSpeaking(false)) : void toggleMic())}
        label={listening ? "Stop and send" : "Talk"}
      />

      <div className={`caption my-line ${mode === "listening" ? "live" : ""} ${mode === "transcribing" ? "pending" : ""}`}>
        {mode === "listening" || mode === "transcribing" ? (
          <span className="live-text">{myText}</span>
        ) : practice && !attemptOnPhrase ? (
          <span className="hint">Toca el micrófono y dila 🎤</span>
        ) : (
          lastMine && (
            <span key={lastMine.id} className="fade">
              {myAttempt ? (
                <AttemptView attempt={myAttempt} onWord={openTip} />
              ) : (
                <>
                  <Clarity text={lastMine.text} />
                  <Translatable text={lastMine.text} open={showTr} onToggle={setShowTr}>
                    <LearnerText text={lastMine.text} onWord={openTip} />
                  </Translatable>
                </>
              )}
            </span>
          )
        )}
      </div>

      {error && <div className="error">{error}</div>}
      {agent.error && <div className="error">{String(agent.error.message ?? agent.error)}</div>}

      <div className="dock">
        <button className={`icon ${panel === "history" ? "on" : ""}`} onClick={() => setPanel(panel === "history" ? "none" : "history")}>
          <ChatIcon />
          <small>Chat</small>
        </button>
        {practice ? (
          <button className="icon" onClick={skipPhrase} disabled={listening || transcribing}>
            <SkipIcon />
            <small>Otra</small>
          </button>
        ) : (
          <button className={`icon ${panel === "type" ? "on" : ""}`} onClick={() => setPanel(panel === "type" ? "none" : "type")}>
            <TypeIcon />
            <small>Escribir</small>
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
        <button className={`icon ${panel === "settings" ? "on" : ""}`} onClick={() => setPanel(panel === "settings" ? "none" : "settings")}>
          <SlidersIcon />
          <small>Ajustes</small>
        </button>
        <button
          className="icon"
          onClick={() => {
            // Start over right away, same topic (change topic from the badge at the top).
            const again = sessionTopic;
            reset();
            begin(again);
          }}
        >
          <RestartIcon />
          <small>Nueva</small>
        </button>
      </div>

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
          <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Type in English…" />
          <button className="send" type="submit">➤</button>
        </form>
      )}

      {panel === "history" && (
        <div className="sheet history">
          {messages.map((m) => (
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

      {panel === "settings" && (
        <div className="sheet settings">
          <label>
            🎙️
            <select value={activeEngine} onChange={(e) => setEngine(e.target.value as Engine)} disabled={listening}>
              <option value="whisper" disabled={!voice.stt}>
                Whisper · this PC · checks pronunciation
              </option>
              <option value="browser" disabled={!browserSttAvailable()}>
                Chrome / Edge · live text
              </option>
            </select>
          </label>
          <label className="toggle">
            <input type="checkbox" checked={handsFree} onChange={(e) => setHandsFree(e.target.checked)} />
            Manos libres: el micrófono se abre solo y envía cuando dejas de hablar
          </label>
          <label className="toggle">
            <input type="checkbox" checked={review} onChange={(e) => setReview(e.target.checked)} />
            Review before sending
          </label>
          <label className="toggle">
            <input type="checkbox" checked={voiceOn} onChange={(e) => setVoiceOn(e.target.checked)} />
            🔊 Voice
          </label>
        </div>
      )}
    </section>
  );
}
