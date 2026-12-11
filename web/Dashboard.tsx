import { useEffect, useState } from "react";
import { FlamingoArt, LagoonArt, SlothArt, ToucanArt } from "./art";
import { RestartIcon, SpeakerIcon } from "./icons";
import { speak } from "./voice";

type Mistake = { id: string; original: string; correction: string; category: string; explanation: string };
type Vocab = { id: string; term: string; meaning: string; example: string };
type Challenge = { title: string; task: string; focus: string; completed: boolean };
type Plan = { goals: string[]; days: { day: string; focus: string; activity: string }[]; notes: string };

type Progress = {
  totals: { mistakes: number; vocab: number; sessions: number; practiceDays: number };
  streakDays: number;
  level: number;
  cefr: string | null;
  english: {
    cefr: string | null;
    confidence: string | null;
    samples: number;
    needs: { samples: number; words: number };
    signals: { key: string; label: string; value: string; score: number }[];
  };
  xp: number;
  nextLevelXp: number;
  levelProgress: number;
  clarity: number | null;
  clarityTrend: number[];
  topCategories: { category: string; count: number }[];
  recentMistakes: Mistake[];
  vocab: Vocab[];
  hardWords: { word: string; count: number }[];
  /** What Flamingo knows about you: it shapes every chat. */
  about?: { world: string; interests: string[] };
  /** Spaced review: what comes back today and what's already learned. */
  review?: { words: string[]; vocab: { term: string; meaning: string }[]; due: number; learned: number };
  practiceDays: string[];
  todaysChallenge: Challenge | null;
  currentPlan: Plan | null;
};

/** Mistake types as pictures: an emoji and one word each. */
const CATEGORY: Record<string, [string, string]> = {
  "verb-tense": ["⏳", "Tiempos"],
  grammar: ["🧩", "Gramática"],
  "word-choice": ["🔤", "Palabras"],
  preposition: ["📍", "Preposiciones"],
  article: ["🅰️", "Artículos"],
  "word-order": ["🔀", "Orden"],
  "spanish-calque": ["🔁", "Calcos"],
  pronunciation: ["👄", "Pronunciación"],
  other: ["✨", "Otros"],
};

// The same day names as the week's plan below (they used to be single letters here).
const WEEK = ["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"];
const DAY_ES: Record<string, string> = { mo: "Lu", tu: "Ma", we: "Mi", th: "Ju", fr: "Vi", sa: "Sá", su: "Do" };

/** A picture for each day's focus, so the week reads at a glance. */
function focusEmoji(focus: string) {
  const f = focus.toLowerCase();
  if (/pronunc|sound|accent/.test(f)) return "👄";
  if (/prepos/.test(f)) return "📍";
  if (/article/.test(f)) return "🅰️";
  if (/tense|past|present|future|verb/.test(f)) return "⏳";
  if (/vocab|word|idiom|phrasal|slang/.test(f)) return "📚";
  if (/listen/.test(f)) return "🎧";
  if (/interview|work|job/.test(f)) return "💼";
  if (/travel|trip/.test(f)) return "✈️";
  if (/conversation|speak|talk|fluency/.test(f)) return "🗣️";
  return "🎯";
}
const grade = (p: number) => (p >= 80 ? "good" : p >= 55 ? "ok" : "bad");
const isoDay = (d: Date) => new Intl.DateTimeFormat("en-CA").format(d);

function lastDays(n: number) {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (n - 1 - i));
    return isoDay(d);
  });
}

/** Monday → Sunday of the current week. */
function thisWeek() {
  const now = new Date();
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return isoDay(d);
  });
}

/** Circular progress ring. */
function Ring({ value, size = 128, stroke = 10 }: { value: number; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg className="ring-svg" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} className="ring-track" fill="none" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        strokeWidth={stroke}
        className="ring-fill"
        fill="none"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - Math.max(0, Math.min(1, value)))}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </svg>
  );
}

/** The last progress seen, also across app restarts: the dashboard shows it at once, then refreshes in place. */
const CACHE_KEY = "flamingo.progress";
function cachedProgress(): Progress | null {
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null") as Progress | null;
    return saved?.english ? saved : null; // an old cache from before the English level: ignore
  } catch {
    return null;
  }
}

/**
 * Stays mounted while you're on the other tab (like Talk), so opening it never starts over:
 * it shows what it had and refreshes in place while visible.
 */
export function Dashboard({ active = true }: { active?: boolean }) {
  const [data, setData] = useState<Progress | null>(cachedProgress);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [more, setMore] = useState(false);

  async function load() {
    try {
      const res = await fetch("/eve/v1/flamingo/progress");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      // Same data: no re-render, nothing on screen moves.
      if (text !== localStorage.getItem(CACHE_KEY)) {
        setData(JSON.parse(text) as Progress);
        localStorage.setItem(CACHE_KEY, text);
      }
      setError(null);
    } catch (err) {
      setError(`No pude cargar tu progreso: ${String(err)}`);
    }
  }

  useEffect(() => {
    if (!active) return;
    void load();
    const t = setInterval(() => !document.hidden && void load(), 8000);
    return () => clearInterval(t);
  }, [active]);

  /**
   * Asks Flamingo's planner for a new challenge or weekly plan, and waits for it: the button says
   * "Preparando…" exactly until the new one is on screen (it used to say so for a fixed 45 s,
   * long after the result had arrived, and looked broken). Says so if it couldn't be made.
   */
  const [failed, setFailed] = useState<string | null>(null);
  async function regenerate(kind: "plan" | "challenge") {
    if (pending) return;
    setPending(kind);
    setFailed(null);
    const part = (p: Progress | null) => JSON.stringify((kind === "challenge" ? p?.todaysChallenge : p?.currentPlan) ?? null);
    const before = part(data);
    try {
      const res = await fetch(`/eve/v1/flamingo/plan/${kind}`, { method: "POST" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      for (let i = 0; i < 24; i++) {
        await new Promise((r) => setTimeout(r, 2500)); // the planner works in the background: up to a minute
        const text = await fetch("/eve/v1/flamingo/progress")
          .then((r) => (r.ok ? r.text() : null))
          .catch(() => null);
        if (!text) continue;
        const next = JSON.parse(text) as Progress;
        if (part(next) !== before) {
          setData(next);
          localStorage.setItem(CACHE_KEY, text);
          setPending(null);
          return;
        }
      }
      throw new Error("timeout");
    } catch {
      setFailed(kind);
      setPending(null);
    }
  }

  // No challenge for today or no weekly plan yet (a new learner, or the morning schedule didn't
  // run): ask the planner once a day instead of leaving the cards empty until you tap ↻.
  useEffect(() => {
    if (!active || !data || pending) return;
    const day = isoDay(new Date());
    for (const kind of ["challenge", "plan"] as const) {
      const missing = kind === "challenge" ? !data.todaysChallenge : !data.currentPlan;
      const key = `flamingo.asked.${kind}`;
      if (missing && localStorage.getItem(key) !== day) {
        localStorage.setItem(key, day);
        void regenerate(kind);
        return; // one at a time: the free model allows few calls a minute
      }
    }
  }, [active, data, pending]);

  // A failed refresh keeps what's on screen; the error only shows when there's nothing to show.
  if (!data) return error ? <div className="error">{error}</div> : <p className="muted">…</p>;

  const practiced = new Set(data.practiceDays);
  const today = isoDay(new Date());
  const todayName = new Date().toLocaleDateString("en-US", { weekday: "long" }).toLowerCase();
  const maxCat = Math.max(1, ...data.topCategories.map((c) => c.count));
  const maxHard = Math.max(1, ...data.hardWords.map((w) => w.count));

  return (
    <section className="dashboard">
      {/* Level: Flamingo in its lagoon, inside the XP ring */}
      <div className="hero">
        <div className="hero-ring">
          <Ring value={data.levelProgress} size={136} stroke={11} />
          <div className="hero-scene">
            <LagoonArt className="orb-scene" />
            <FlamingoArt className="hero-flamingo" inWater />
          </div>
        </div>
        <div className="hero-text">
          <span className="hero-level">
            {data.english.cefr ? `Inglés ${data.english.cefr}` : "Inglés: midiendo…"}
          </span>
          <span className="hero-band">{data.english.cefr ? BAND_NAMES[data.english.cefr] : "Habla en inglés y te digo tu nivel"}</span>
          <span className="xp-small">
            Práctica: nivel {data.level}
            <br />
            {data.xp} / {data.nextLevelXp} XP
          </span>
        </div>
        <EnglishLevel e={data.english} />
      </div>

      <div className="tiles">
        <div className="tile">
          <span className="tile-icon">🔥</span>
          <b>{data.streakDays}</b>
          <small>racha</small>
        </div>
        <div className={`tile ${data.clarity != null ? grade(data.clarity) : ""}`}>
          <span className="tile-icon">🎯</span>
          <b>{data.clarity != null ? `${data.clarity}%` : "–"}</b>
          <small>claridad</small>
        </div>
        <div className="tile">
          <span className="tile-icon">📚</span>
          <b>{data.totals.vocab}</b>
          <small>palabras</small>
        </div>
        <div className="tile">
          <span className="tile-icon">✏️</span>
          <b>{data.totals.mistakes}</b>
          <small>correcciones</small>
        </div>
      </div>

      {/* This week + last 4 weeks */}
      <article className="card">
        <h3>🔥 Tu práctica</h3>
        <div className="week">
          {thisWeek().map((d, i) => (
            <span key={d} className={`wday ${practiced.has(d) ? "on" : ""} ${d === today ? "today" : ""}`}>
              {practiced.has(d) ? "🔥" : WEEK[i]}
            </span>
          ))}
        </div>
        <div className="calendar">
          {lastDays(28).map((d) => (
            <span key={d} title={d} className={practiced.has(d) ? "on" : ""} />
          ))}
        </div>
      </article>

      {/* Pronunciation clarity, turn by turn */}
      {data.clarityTrend.length > 1 && (
        <article className="card">
          <h3>👄 Pronunciación</h3>
          <div className="spark">
            {data.clarityTrend.map((v, i) => (
              <i key={i} className={grade(v)} style={{ height: `${Math.max(8, v)}%` }} title={`${v}%`} />
            ))}
          </div>
        </article>
      )}

      <article className="card about-card">
        <h3>🦩 Flamingo te conoce</h3>
        {data.about?.world || data.about?.interests.length ? (
          <div className="words">
            {data.about.world && <span className="about-chip world">💼 {data.about.world}</span>}
            {data.about.interests.map((i) => (
              <span key={i} className="about-chip">
                {i}
              </span>
            ))}
          </div>
        ) : (
          <p className="muted">Cuéntale a qué te dedicas y qué te gusta: hablará de tu mundo.</p>
        )}
      </article>

      {data.review && data.review.vocab.length > 0 && (
        <article className="card">
          <h3>🔁 Vuelven hoy</h3>
          <ul className="review-list">
            {data.review.vocab.map((v) => (
              <li key={v.term}>
                <button className="word-chip" onClick={() => void speak(v.term, true)} title="Escuchar">
                  <SpeakerIcon className="ico tiny" /> {v.term}
                </button>
                <span className="muted">{v.meaning}</span>
              </li>
            ))}
          </ul>
        </article>
      )}

      {data.hardWords.length > 0 && (
        <article className="card">
          <h3>
            🗣️ Repite estas
            {data.review && data.review.learned > 0 && <small className="learned"> · {data.review.learned} ya aprendidas</small>}
          </h3>
          <div className="words">
            {data.hardWords.map((w) => (
              <button
                key={w.word}
                className="word-chip"
                style={{ ["--heat" as string]: String(w.count / maxHard) }}
                onClick={() => void speak(w.word, true)}
                title="Escuchar"
              >
                <SpeakerIcon className="ico tiny" /> {w.word}
              </button>
            ))}
          </div>
        </article>
      )}

      <article className="card challenge-card">
        <ToucanArt className="challenge-art" />
        <div className="challenge-body">
          <h3>{data.todaysChallenge?.completed ? "✅" : "🎯"} Reto de hoy</h3>
          {data.todaysChallenge ? (
            <>
              <strong>{data.todaysChallenge.title}</strong>
              <p>{data.todaysChallenge.task}</p>
            </>
          ) : (
            <p className="muted">{pending === "challenge" ? "Preparando tu reto…" : "Un reto corto para hablar hoy."}</p>
          )}
          {failed === "challenge" && <p className="make-failed">No se pudo crear ahora. Toca de nuevo en un momento.</p>}
        </div>
        {/* A button that says what it does (it was a bare ↻). */}
        <button className="make-btn" disabled={pending !== null} onClick={() => void regenerate("challenge")}>
          {pending === "challenge" ? "Preparando…" : (
            <>
              <RestartIcon className="ico tiny" /> {data.todaysChallenge ? "Otro reto" : "Crear reto"}
            </>
          )}
        </button>
      </article>

      <article className="card">
        {/* The sloth keeps an empty card company; with a plan, the days need the room. */}
        {!data.currentPlan && <SlothArt className="card-art" />}
        <header>
          <h3>🗓️ Semana</h3>
          <button className="make-btn" disabled={pending !== null} onClick={() => void regenerate("plan")}>
            {pending === "plan" ? "Preparando…" : (
              <>
                <RestartIcon className="ico tiny" /> {data.currentPlan ? "Otro plan" : "Crear plan"}
              </>
            )}
          </button>
        </header>
        {data.currentPlan ? (
          <>
            <div className="plan-days">
              {data.currentPlan.days.map((d) => (
                <button
                  key={d.day}
                  className={`plan-day ${d.day.toLowerCase() === todayName ? "today" : ""} ${openDay === d.day ? "open" : ""}`}
                  onClick={() => setOpenDay(openDay === d.day ? null : d.day)}
                >
                  <b>{DAY_ES[d.day.slice(0, 2).toLowerCase()] ?? d.day.slice(0, 2)}</b>
                  <span className="plan-emoji">{focusEmoji(d.focus)}</span>
                </button>
              ))}
            </div>
            {openDay && (
              <p className="plan-activity fade">
                <b>{data.currentPlan.days.find((d) => d.day === openDay)?.focus}</b>
                <br />
                {data.currentPlan.days.find((d) => d.day === openDay)?.activity}
              </p>
            )}
          </>
        ) : (
          <p className="muted">{pending === "plan" ? "Preparando tu semana…" : "Flamingo arma qué practicar cada día."}</p>
        )}
      </article>

      {data.topCategories.length > 0 && (
        <article className="card">
          <h3>⚠️ Ojo con</h3>
          <div className="bubbles">
            {data.topCategories.slice(0, 6).map((c) => {
              const [emoji, label] = CATEGORY[c.category] ?? ["✨", c.category];
              return (
                <div key={c.category} className="bubble-cat" style={{ ["--size" as string]: String(0.7 + (0.3 * c.count) / maxCat) }}>
                  <div className="bubble-dot">
                    <span>{emoji}</span>
                    <b>{c.count}</b>
                  </div>
                  <small>{label}</small>
                </div>
              );
            })}
          </div>
        </article>
      )}

      {(data.recentMistakes.length > 0 || data.vocab.length > 0) && (
        <article className="card">
          <header>
            <h3>✏️ Lo último</h3>
            <button className="make-btn" onClick={() => setMore(!more)} aria-expanded={more}>
              {more ? "Ver menos" : "Ver todo"}
            </button>
          </header>
          {[...data.recentMistakes]
            .reverse()
            .slice(0, more ? 8 : 3)
            .map((m) => (
              <div key={m.id} className="mini-fix" title={m.explanation}>
                <s>{m.original}</s>
                <span>→</span>
                <b>{m.correction}</b>
              </div>
            ))}
          {[...data.vocab]
            .reverse()
            .slice(0, more ? 8 : 3)
            .map((v) => (
              <button key={v.id} className="mini-word" onClick={() => void speak(v.term, true)} title={v.example}>
                <SpeakerIcon className="ico tiny" />
                <b>{v.term}</b>
                <span>{v.meaning}</span>
              </button>
            ))}
        </article>
      )}
    </section>
  );
}

const BANDS = ["A1", "A2", "B1", "B2", "C1", "C2"];
const BAND_NAMES: Record<string, string> = {
  A1: "Principiante",
  A2: "Básico",
  B1: "Intermedio",
  B2: "Intermedio alto",
  C1: "Avanzado",
  C2: "Dominio total",
};

/** The six CEFR steps, A1 to C2, with theirs lit and the ones below filled. */
function Ladder({ cefr }: { cefr: string | null }) {
  const at = cefr ? BANDS.indexOf(cefr) : -1;
  return (
    <ol className="ladder" aria-label={cefr ? `Tu nivel: ${cefr}, de A1 a C2` : "Niveles de A1 a C2"}>
      {BANDS.map((b, i) => (
        <li key={b} className={i < at ? "below" : i === at ? "here" : ""} title={BAND_NAMES[b]}>
          {b}
        </li>
      ))}
    </ol>
  );
}

/** Their measured English level: or how much they still need to say before there is one. */
function EnglishLevel({ e }: { e: Progress["english"] }) {
  const [open, setOpen] = useState(false);
  if (!e.cefr) {
    const left = Math.max(e.needs.samples, Math.ceil(e.needs.words / 10));
    return (
      <>
        <Ladder cefr={null} />
        <span className="english measuring">
          Midiendo tu inglés: habla {left} {left === 1 ? "frase más" : "frases más"} en inglés
        </span>
      </>
    );
  }
  return (
    <>
      <Ladder cefr={e.cefr} />
      <button type="button" className="english" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>
          Cómo lo calculo · confianza {e.confidence}
          <small> ({e.samples} frases) {open ? "▴" : "▾"}</small>
        </span>
      </button>
      {open && (
        <ul className="signals">
          {e.signals.map((s) => (
            <li key={s.key}>
              <span>{s.label}</span>
              <b>{s.value}</b>
              <i>{BANDS[Math.round(s.score)]}</i>
            </li>
          ))}
          <li className="signals-note">
            Lo calculo con lo que dices en inglés (tus últimas 40 frases), no con cuánto practicas.
          </li>
        </ul>
      )}
    </>
  );
}
