import { useEffect, useState } from "react";

type Mistake = { id: string; at: string; original: string; correction: string; category: string; explanation: string };
type Vocab = { id: string; term: string; meaning: string; example: string };
type Challenge = { date: string; title: string; task: string; focus: string; completed: boolean };
type Plan = { weekOf: string; goals: string[]; days: { day: string; focus: string; activity: string }[]; notes: string };
type Session = { at: string; topic: string; didWell: string; toPractice: string; newExpression: string; estimatedLevel?: string };

type Progress = {
  totals: { mistakes: number; vocab: number; sessions: number; practiceDays: number };
  streakDays: number;
  topCategories: { category: string; count: number }[];
  recentMistakes: Mistake[];
  vocab: Vocab[];
  practiceDays: string[];
  todaysChallenge: Challenge | null;
  currentPlan: Plan | null;
  lastSession: Session | null;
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

function last28Days() {
  const days: string[] = [];
  const d = new Date();
  for (let i = 27; i >= 0; i--) {
    const x = new Date(d);
    x.setDate(d.getDate() - i);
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
      const res = await fetch("/eve/v1/coach/progress");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setData((await res.json()) as Progress);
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
    await fetch(`/eve/v1/coach/plan/${kind}`, { method: "POST" });
    // The planner works in the background; the 5s refresh picks up the result.
    setTimeout(() => setPending(null), 45_000);
  }

  if (error) return <div className="error">{error}</div>;
  if (!data) return <p className="muted">Loading…</p>;

  const max = Math.max(1, ...data.topCategories.map((c) => c.count));
  const practiced = new Set(data.practiceDays);

  return (
    <section className="dashboard">
      <div className="stats">
        <Stat label="Day streak" value={data.streakDays} accent />
        <Stat label="Sessions" value={data.totals.sessions} />
        <Stat label="Corrections" value={data.totals.mistakes} />
        <Stat label="New words" value={data.totals.vocab} />
      </div>

      <div className="grid">
        <article className="card">
          <header>
            <h3>Today's challenge</h3>
            <button className="ghost" disabled={pending !== null} onClick={() => void regenerate("challenge")}>
              {pending === "challenge" ? "Planning…" : "New challenge"}
            </button>
          </header>
          {data.todaysChallenge ? (
            <div className={`challenge ${data.todaysChallenge.completed ? "done" : ""}`}>
              <strong>{data.todaysChallenge.completed ? "✅ " : "🎯 "}{data.todaysChallenge.title}</strong>
              <p>{data.todaysChallenge.task}</p>
              <small>Focus: {data.todaysChallenge.focus}</small>
            </div>
          ) : (
            <p className="muted">No challenge yet today. It's created every morning at 8:00, or press “New challenge”.</p>
          )}
        </article>

        <article className="card">
          <h3>Practice calendar</h3>
          <div className="calendar">
            {last28Days().map((d) => (
              <span key={d} title={d} className={practiced.has(d) ? "on" : ""} />
            ))}
          </div>
          <small className="muted">Last 4 weeks</small>
        </article>

        <article className="card">
          <h3>What I get wrong most</h3>
          {data.topCategories.length === 0 && <p className="muted">Talk with Coach to see your patterns here.</p>}
          {data.topCategories.map((c) => (
            <div key={c.category} className="bar">
              <span>{LABELS[c.category] ?? c.category}</span>
              <div><i style={{ width: `${(c.count / max) * 100}%` }} /></div>
              <b>{c.count}</b>
            </div>
          ))}
        </article>

        <article className="card wide">
          <header>
            <h3>This week's plan</h3>
            <button className="ghost" disabled={pending !== null} onClick={() => void regenerate("plan")}>
              {pending === "plan" ? "Planning…" : "Regenerate plan"}
            </button>
          </header>
          {data.currentPlan ? (
            <>
              <ul className="goals">
                {data.currentPlan.goals.map((g) => <li key={g}>{g}</li>)}
              </ul>
              <div className="days">
                {data.currentPlan.days.map((d) => (
                  <div key={d.day} className="day">
                    <b>{d.day}</b>
                    <span className="focus">{d.focus}</span>
                    <p>{d.activity}</p>
                  </div>
                ))}
              </div>
              <p className="notes">{data.currentPlan.notes}</p>
            </>
          ) : (
            <p className="muted">The planner builds a new plan every Sunday at 20:00, or press “Regenerate plan”.</p>
          )}
        </article>

        <article className="card">
          <h3>Recent corrections</h3>
          {data.recentMistakes.length === 0 && <p className="muted">None yet.</p>}
          {[...data.recentMistakes].reverse().map((m) => (
            <div key={m.id} className="mistake">
              <s>{m.original}</s>
              <span>{m.correction}</span>
              <small>{m.explanation}</small>
            </div>
          ))}
        </article>

        <article className="card">
          <h3>My words</h3>
          {data.vocab.length === 0 && <p className="muted">None yet.</p>}
          {[...data.vocab].reverse().slice(0, 12).map((v) => (
            <div key={v.id} className="vocab">
              <b>{v.term}</b> — {v.meaning}
              <small>“{v.example}”</small>
            </div>
          ))}
        </article>

        {data.lastSession && (
          <article className="card">
            <h3>Last session</h3>
            <p><b>Topic:</b> {data.lastSession.topic}</p>
            <p><b>👍</b> {data.lastSession.didWell}</p>
            <p><b>🎯</b> {data.lastSession.toPractice}</p>
            <p><b>✨</b> {data.lastSession.newExpression}</p>
            {data.lastSession.estimatedLevel && <p className="level">Level {data.lastSession.estimatedLevel}</p>}
          </article>
        )}
      </div>
    </section>
  );
}

function Stat({ label, value, accent }: { label: string; value: number; accent?: boolean }) {
  return (
    <div className={`stat ${accent ? "accent" : ""}`}>
      <b>{value}</b>
      <span>{label}</span>
    </div>
  );
}
