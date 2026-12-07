import { useEffect, useState } from "react";
import { CapybaraArt, FlamingoArt, SlothArt, ToucanArt } from "./art";

type Mistake = { id: string; original: string; correction: string; category: string; explanation: string };
type Vocab = { id: string; term: string; meaning: string; example: string };
type Challenge = { title: string; task: string; focus: string; completed: boolean };
type Plan = { goals: string[]; days: { day: string; focus: string; activity: string }[]; notes: string };

type Progress = {
  totals: { mistakes: number; vocab: number; sessions: number; practiceDays: number };
  streakDays: number;
  level: number;
  cefr: string;
  xp: number;
  nextLevelXp: number;
  levelProgress: number;
  topCategories: { category: string; count: number }[];
  recentMistakes: Mistake[];
  vocab: Vocab[];
  hardWords: { word: string; count: number }[];
  practiceDays: string[];
  todaysChallenge: Challenge | null;
  currentPlan: Plan | null;
};

const LABELS: Record<string, string> = {
  "verb-tense": "Verb tenses",
  grammar: "Grammar",
  "word-choice": "Word choice",
  preposition: "Prepositions",
  article: "Articles",
  "word-order": "Word order",
  "spanish-calque": "Spanish-isms",
  pronunciation: "Pronunciation",
  other: "Other",
};

function lastDays(n: number) {
  const days: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const x = new Date();
    x.setDate(x.getDate() - i);
    days.push(new Intl.DateTimeFormat("en-CA").format(x));
  }
  return days;
}

export function Dashboard() {
  const [data, setData] = useState<Progress | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      const res = await fetch("/eve/v1/flamingo/progress");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setData((await res.json()) as Progress);
      setError(null);
    } catch (err) {
      setError(`Couldn't load progress: ${String(err)}`);
    }
  }

  useEffect(() => {
    void load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);

  async function regenerate(kind: "plan" | "challenge") {
    setPending(kind);
    await fetch(`/eve/v1/flamingo/plan/${kind}`, { method: "POST" });
    setTimeout(() => setPending(null), 45_000); // the planner works in the background
  }

  if (error) return <div className="error">{error}</div>;
  if (!data) return <p className="muted">…</p>;

  const max = Math.max(1, ...data.topCategories.map((c) => c.count));
  const practiced = new Set(data.practiceDays);
  const today = new Date().toLocaleDateString("en-US", { weekday: "long" });

  return (
    <section className="dashboard">
      <div className="level-banner">
        <div className="badge">
          Lv {data.level}
          <small>{data.cefr}</small>
        </div>
        <div className="xp">
          <div>
            <i style={{ width: `${Math.round(Math.min(1, data.levelProgress) * 100)}%` }} />
          </div>
          <span>
            {data.xp} / {data.nextLevelXp} XP
          </span>
        </div>
        <FlamingoArt className="banner-art" />
      </div>

      <div className="stats">
        <div className="stat" title="Day streak">
          <b>{data.streakDays}</b>
          <span>🔥</span>
        </div>
        <div className="stat" title="New words">
          <b>{data.totals.vocab}</b>
          <span>📚</span>
        </div>
        <div className="stat" title="Corrections">
          <b>{data.totals.mistakes}</b>
          <span>✏️</span>
        </div>
      </div>

      <article className="card">
        <ToucanArt className="card-art" />
        <header>
          <h3>🎯 Today</h3>
          <button className="ghost" disabled={pending !== null} onClick={() => void regenerate("challenge")}>
            {pending === "challenge" ? "…" : "↻"}
          </button>
        </header>
        {data.todaysChallenge ? (
          <div className={`challenge ${data.todaysChallenge.completed ? "done" : ""}`}>
            <strong>{data.todaysChallenge.completed ? "✅ " : ""}{data.todaysChallenge.title}</strong>
            <p>{data.todaysChallenge.task}</p>
          </div>
        ) : (
          <p className="muted">↻ for a new challenge</p>
        )}
      </article>

      {data.hardWords.length > 0 && (
        <article className="card">
          <CapybaraArt className="card-art" />
          <h3>🗣️ Say these again</h3>
          <div className="words">
            {data.hardWords.map((w) => (
              <span key={w.word}>
                {w.word}
                <b>×{w.count}</b>
              </span>
            ))}
          </div>
        </article>
      )}

      <article className="card">
        <SlothArt className="card-art" />
        <header>
          <h3>🗓️ This week</h3>
          <button className="ghost" disabled={pending !== null} onClick={() => void regenerate("plan")}>
            {pending === "plan" ? "…" : "↻"}
          </button>
        </header>
        {data.currentPlan ? (
          <div className="days">
            {data.currentPlan.days.map((d) => (
              <div key={d.day} className={`day ${d.day.toLowerCase() === today.toLowerCase() ? "today" : ""}`}>
                <b>{d.day.slice(0, 3)}</b>
                <span className="focus">{d.focus}</span>
                <p>{d.activity}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">↻ to plan your week</p>
        )}
      </article>

      <article className="card">
        <h3>📅</h3>
        <div className="calendar">
          {lastDays(28).map((d) => (
            <span key={d} title={d} className={practiced.has(d) ? "on" : ""} />
          ))}
        </div>
      </article>

      {data.topCategories.length > 0 && (
        <article className="card">
          <h3>⚠️ Watch out</h3>
          {data.topCategories.slice(0, 5).map((c) => (
            <div key={c.category} className="bar">
              <span>{LABELS[c.category] ?? c.category}</span>
              <div>
                <i style={{ width: `${(c.count / max) * 100}%` }} />
              </div>
              <b>{c.count}</b>
            </div>
          ))}
        </article>
      )}

      {data.recentMistakes.length > 0 && (
        <article className="card">
          <h3>✏️ Fixes</h3>
          {[...data.recentMistakes].reverse().slice(0, 5).map((m) => (
            <div key={m.id} className="list-item">
              <s>{m.original}</s>
              <span className="fix">{m.correction}</span>
              <small>{m.explanation}</small>
            </div>
          ))}
        </article>
      )}

      {data.vocab.length > 0 && (
        <article className="card">
          <h3>📚 My words</h3>
          {[...data.vocab].reverse().slice(0, 8).map((v) => (
            <div key={v.id} className="list-item">
              <span>
                <b>{v.term}</b> · {v.meaning}
              </span>
              <small>“{v.example}”</small>
            </div>
          ))}
        </article>
      )}
    </section>
  );
}
