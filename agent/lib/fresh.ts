/**
 * Something current to talk about: the films, series, albums, games and sports events people are
 * reading about on Wikipedia today (its free "most read" feed: no key, no account, nothing about
 * the learner is sent). News, politics, deaths and crimes are left out: a tutor's small talk
 * stays light. Web search itself isn't available on the free model tier.
 *
 * Never slows a reply: it answers from memory and refreshes in the background, so the first chat
 * of the day (on each server instance) simply has nothing current yet.
 */

const LIGHT = /\b(film|movie|television series|tv series|miniseries|anime|album|song|video game|tournament|championship|world cup|grand prix|olympic)/i;
const HEAVY = /\b(kill|death|died|murder|shoot|attack|war|politic|election|president|minister|scandal|crash|disaster|trial|arrest|abuse|terror|massacre|suicide|convicted|criminal)/i;

type Article = { normalizedtitle?: string; description?: string };

/** The light, talkable entries of a most-read list: "Avengers: Doomsday (upcoming Marvel Studios film)". */
export function talkable(articles: Article[], max = 4): string[] {
  const out: string[] = [];
  for (const a of articles) {
    const title = (a.normalizedtitle ?? "").trim();
    const about = (a.description ?? "").trim();
    if (!title || !about || /^list of/i.test(title)) continue;
    if (/\((born|\d{4}\s*[–-]\s*\d{4})/.test(about)) continue; // people: talk about works, not lives
    if (!LIGHT.test(about) || HEAVY.test(`${title} ${about}`)) continue;
    // "Ramayana (2026 film)" already says what it is.
    out.push(/\(.+\)$/.test(title) ? title : `${title} (${about.replace(/\s*\(.*?\)\s*$/, "")})`);
    if (out.length >= max) break;
  }
  return out;
}

let cache: { day: string; topics: string[] } | null = null;
let loading = false;

async function refresh(day: string) {
  loading = true;
  try {
    const [y, m, d] = day.split("-");
    const res = await fetch(`https://en.wikipedia.org/api/rest_v1/feed/featured/${y}/${m}/${d}`, {
      headers: { "user-agent": "language-tutor-app/1.0", accept: "application/json" },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(`feed ${res.status}`);
    const feed = (await res.json()) as { mostread?: { articles?: Article[] } };
    cache = { day, topics: talkable(feed.mostread?.articles ?? []) };
  } catch {
    cache = { day, topics: cache?.topics ?? [] }; // no retry storm: try again tomorrow (or on the next instance)
  } finally {
    loading = false;
  }
}

/** Today's light topics, if already known. Starts loading them otherwise. FLAMINGO_FRESH=off disables it. */
export function freshTopics(day: string): string[] {
  if (process.env.FLAMINGO_FRESH === "off" || process.env.VITEST) return [];
  if (cache?.day !== day && !loading) void refresh(day);
  return cache?.day === day ? cache.topics : [];
}
