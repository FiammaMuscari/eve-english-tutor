/**
 * Flamingo's progress in Supabase (free Postgres), shared by every server that runs Flamingo
 * (the Hugging Face Space and the PC): whichever answers, the learner finds their progress.
 *
 * One table of small JSON documents, keyed by the same relative paths the disk store uses
 * ("learners/<id>.json", "accounts/<hash>.json"). Each row has a version number: a save only
 * lands if nobody saved since it was read, so two servers never overwrite each other.
 *
 * Talks to Supabase's REST API with fetch: no client library in the bundle.
 *
 *   create table flamingo_docs (
 *     path text primary key,
 *     body jsonb not null,
 *     version bigint not null default 1,
 *     updated_at timestamptz not null default now()
 *   );
 *   alter table flamingo_docs enable row level security; -- no policies: only the server key reads it
 *
 * Opt in with FLAMINGO_STORAGE=supabase plus SUPABASE_URL and SUPABASE_SECRET_KEY, so a PC
 * with the keys in .env.local never touches the real progress by accident.
 */

const TABLE = "flamingo_docs";

export function usesSupabase() {
  return process.env.FLAMINGO_STORAGE === "supabase" && Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY);
}

function headers(extra: Record<string, string> = {}) {
  const key = process.env.SUPABASE_SECRET_KEY!;
  return {
    apikey: key,
    // Legacy keys are JWTs and also go as a bearer token; the new sb_secret_ keys go in apikey only.
    ...(key.startsWith("eyJ") ? { authorization: `Bearer ${key}` } : {}),
    "content-type": "application/json",
    ...extra,
  };
}

const rows = (query = "") => `${process.env.SUPABASE_URL!.replace(/\/+$/, "")}/rest/v1/${TABLE}${query}`;
const eq = (value: string | number) => `eq.${encodeURIComponent(String(value))}`;

async function fail(res: Response, what: string): Promise<never> {
  throw new Error(`Supabase ${what} failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
}

export interface Doc<T> {
  body: T;
  version: number;
}

/** One document, or null when there is none. */
export async function getDoc<T>(path: string, fetcher: typeof fetch = fetch): Promise<Doc<T> | null> {
  const res = await fetcher(rows(`?path=${eq(path)}&select=body,version`), { headers: headers(), signal: AbortSignal.timeout(8_000) });
  if (!res.ok) await fail(res, "read");
  const [row] = (await res.json()) as Doc<T>[];
  return row ?? null;
}

/**
 * Saves a document. With `version` (from getDoc) it only lands if the row still has that version;
 * without it, only if there is no row yet. False means someone saved first: read again and retry.
 */
export async function putDoc(path: string, body: unknown, version?: number, fetcher: typeof fetch = fetch): Promise<boolean> {
  const now = new Date().toISOString();
  if (version === undefined) {
    const res = await fetcher(rows(), {
      method: "POST",
      headers: headers({ prefer: "return=minimal" }),
      body: JSON.stringify({ path, body, version: 1, updated_at: now }),
      signal: AbortSignal.timeout(8_000),
    });
    if (res.status === 409) return false; // created by someone else meanwhile
    if (!res.ok) await fail(res, "insert");
    return true;
  }
  const res = await fetcher(rows(`?path=${eq(path)}&version=${eq(version)}&select=version`), {
    method: "PATCH",
    headers: headers({ prefer: "return=representation" }),
    body: JSON.stringify({ body, version: version + 1, updated_at: now }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) await fail(res, "update");
  return ((await res.json()) as unknown[]).length === 1;
}

/** Saves a document whatever is there (an account's pointer: written once, never edited). */
export async function setDoc(path: string, body: unknown, fetcher: typeof fetch = fetch) {
  const res = await fetcher(rows(), {
    method: "POST",
    headers: headers({ prefer: "resolution=merge-duplicates,return=minimal" }),
    body: JSON.stringify({ path, body, updated_at: new Date().toISOString() }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) await fail(res, "save");
}
