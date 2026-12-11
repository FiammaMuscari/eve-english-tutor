import { useEffect, useState } from "react";
import { tr } from "./i18n";
import { FlamingoArt, LagoonArt } from "./art";
import { SpeakerIcon } from "./icons";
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
    provisional?: boolean;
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
  "verb-tense": ["⏳", tr("Tiempos")],
  grammar: ["🧩", tr("Gramática")],
  "word-choice": ["🔤", tr("Palabras")],
  preposition: ["📍", tr("Preposiciones")],
  article: ["🅰️", tr("Artículos")],
  "word-order": ["🔀", tr("Orden")],
  "spanish-calque": ["🔁", tr("Calcos")],
  pronunciation: ["👄", tr("Pronunciación")],
  other: ["✨", tr("Otros")],
};

// The same day names as the week's plan below (they used to be single letters here).
const WEEK = ["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"];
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
import { learning } from "./learner";

// One cached copy per language being learned: switching never shows the other side's numbers.
const CACHE_KEY = learning === "es" ? "flamingo.progress.es" : "flamingo.progress";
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
  const [error, setError] = useState<string | null>(null);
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

  // A failed refresh keeps what's on screen; the error only shows when there's nothing to show.
  if (!data) return error ? <div className="error">{error}</div> : <p className="muted">…</p>;

  const practiced = new Set(data.practiceDays);
  const today = isoDay(new Date());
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
            {learning === "es" ? "Español" : data.english.cefr ? `${tr("Inglés")} ${data.english.cefr}` : tr("Tu inglés")}
          </span>
          <span className="hero-band">
            {learning === "es"
              ? "Aprendiendo español"
              : data.english.cefr
                ? `${tr(BAND_NAMES[data.english.cefr]!)}${data.english.provisional ? ` · ${tr("provisional")}` : ""}`
                : tr("Di una frase en un chat y verás tu nivel")}
          </span>
          <span className="xp-small">
            {tr("Práctica: nivel")} {data.level}
            <br />
            {data.xp} / {data.nextLevelXp} XP
          </span>
        </div>
        {learning !== "es" && <EnglishLevel e={data.english} />}
      </div>

      <div className="tiles">
        <div className="tile">
          <span className="tile-icon">🔥</span>
          <b>{data.streakDays}</b>
          <small>{tr("racha")}</small>
        </div>
        <div className={`tile ${data.clarity != null ? grade(data.clarity) : ""}`}>
          <span className="tile-icon">🎯</span>
          <b>{data.clarity != null ? `${data.clarity}%` : "–"}</b>
          <small>{tr("claridad")}</small>
        </div>
        <div className="tile">
          <span className="tile-icon">📚</span>
          <b>{data.totals.vocab}</b>
          <small>{tr("palabras")}</small>
        </div>
        <div className="tile">
          <span className="tile-icon">✏️</span>
          <b>{data.totals.mistakes}</b>
          <small>{tr("correcciones")}</small>
        </div>
      </div>

      {/* This week + last 4 weeks */}
      <article className="card">
        <h3>{tr("🔥 Tu práctica")}</h3>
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
          <h3>{tr("👄 Pronunciación")}</h3>
          <div className="spark">
            {data.clarityTrend.map((v, i) => (
              <i key={i} className={grade(v)} style={{ height: `${Math.max(8, v)}%` }} title={`${v}%`} />
            ))}
          </div>
        </article>
      )}

      <article className="card about-card">
        <h3>{tr("🦩 Flamingo te conoce")}</h3>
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
          <p className="muted">{tr("Cuéntale a qué te dedicas y qué te gusta: hablará de tu mundo.")}</p>
        )}
      </article>

      {data.review && data.review.vocab.length > 0 && (
        <article className="card">
          <h3>{tr("🔁 Vuelven hoy")}</h3>
          <ul className="review-list">
            {data.review.vocab.map((v) => (
              <li key={v.term}>
                <button className="word-chip" onClick={() => void speak(v.term, true)} title={tr("Escuchar")}>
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
            {tr("🗣️ Repite estas")}
            {data.review && data.review.learned > 0 && <small className="learned"> · {data.review.learned} {tr("ya aprendidas")}</small>}
          </h3>
          <div className="words">
            {data.hardWords.map((w) => (
              <button
                key={w.word}
                className="word-chip"
                style={{ ["--heat" as string]: String(w.count / maxHard) }}
                onClick={() => void speak(w.word, true)}
                title={tr("Escuchar")}
              >
                <SpeakerIcon className="ico tiny" /> {w.word}
              </button>
            ))}
          </div>
        </article>
      )}

      {data.topCategories.length > 0 && (
        <article className="card">
          <h3>{tr("⚠️ Ojo con")}</h3>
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
            <h3>{tr("✏️ Lo último")}</h3>
            <button className="make-btn" onClick={() => setMore(!more)} aria-expanded={more}>
              {more ? tr("Ver menos") : tr("Ver todo")}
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
/** The level breakdown's values, said in the interface's language ("11.2 palabras por turno"). */
function trValue(v: string) {
  return v
    .replace(/palabras por turno/, tr("palabras por turno"))
    .replace(/% distintas/, `% ${tr("distintas")}`)
    .replace(/ por turno$/, ` ${tr("por turno")}`)
    .replace(/ de 6$/, ` ${tr("de 6")}`)
    .replace(/errores cada 100 palabras/, tr("errores cada 100 palabras"));
}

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
    <ol className="ladder" aria-label={cefr ? `${tr("Tu nivel")}: ${cefr}, A1–C2` : tr("Niveles de A1 a C2")}>
      {BANDS.map((b, i) => (
        <li key={b} className={i < at ? "below" : i === at ? "here" : ""} title={tr(BAND_NAMES[b]!)}>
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
        <span className="english measuring">{tr("Tu nivel aparece con tu primera frase en Libre, Charla o Trabajo.")}</span>
      </>
    );
  }
  return (
    <>
      <Ladder cefr={e.cefr} />
      <button type="button" className="english" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>
          {tr("Cómo lo calculo")} · {e.provisional ? tr("provisional") : `${tr("confianza")} ${tr(e.confidence ?? "")}`}
          <small> ({e.samples} {tr("frases")}) {open ? "▴" : "▾"}</small>
        </span>
      </button>
      {open && (
        <ul className="signals">
          {e.signals.map((s) => (
            <li key={s.key}>
              <span>{tr(s.label)}</span>
              <b>{trValue(s.value)}</b>
              <i>{BANDS[Math.round(s.score)]}</i>
            </li>
          ))}
          <li className="signals-note">
            {tr("Lo calculo con lo que dices en inglés (tus últimas 40 frases), no con cuánto practicas.")}
          </li>
        </ul>
      )}
    </>
  );
}
