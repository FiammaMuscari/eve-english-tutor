// Flamingo's front door on Cloudflare Pages (free): the app is static there, and every /eve/…
// request goes to one of the servers that run Flamingo's brain and voice. Whichever is up
// answers; if one is down or asleep, the next one does. The learner never notices: same address,
// same progress (both servers keep it in Supabase).
//
// FLAMINGO_BACKENDS (a Pages variable): name=url pairs in order of preference, e.g.
//   pc=https://my-pc.tailnet.ts.net,space=https://user-flamingo.hf.space
// HF_TOKEN (optional, a Pages secret): lets a private Hugging Face Space through.
//
// A conversation lives on the server that started it, so a cookie keeps each learner on the
// same server while it answers.

const COOKIE = "flamingo-server";
// Waiting for the first byte of an answer: a server that is off fails at once; one that hangs
// gets this long. (A chat reply starts streaming in well under this.)
const HEADERS_MS = 9_000;
// Answers that mean "this server can't take it right now": try the next.
const UNAVAILABLE = new Set([502, 503, 504, 520, 521, 522, 523, 524, 530]);

/** [{ name, url }] from "a=https://…,b=https://…". */
export function parseBackends(text = "") {
  return text
    .split(",")
    .map((pair) => pair.trim())
    .filter(Boolean)
    .map((pair) => {
      const at = pair.indexOf("=");
      return { name: pair.slice(0, at).trim(), url: pair.slice(at + 1).trim().replace(/\/+$/, "") };
    })
    .filter((b) => b.name && /^https?:\/\//.test(b.url));
}

function cookieOf(request) {
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`).exec(request.headers.get("cookie") ?? "");
  return m ? decodeURIComponent(m[1]) : null;
}

/** The servers to try, the learner's own first. */
export function order(backends, preferred) {
  const mine = backends.find((b) => b.name === preferred);
  return mine ? [mine, ...backends.filter((b) => b !== mine)] : backends;
}

export async function forward(request, env, fetcher = fetch) {
  const backends = parseBackends(env.FLAMINGO_BACKENDS);
  if (!backends.length) return new Response("FLAMINGO_BACKENDS no está configurado.", { status: 500 });
  const url = new URL(request.url);
  // The body is read once, so it can be sent again to the next server.
  const body = request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer();
  const preferred = cookieOf(request);
  let last = null;
  for (const backend of order(backends, preferred)) {
    const headers = new Headers(request.headers);
    headers.delete("cookie"); // the servers need none of the page's cookies
    headers.delete("host");
    headers.set("x-forwarded-host", url.host);
    if (env.HF_TOKEN && backend.url.endsWith(".hf.space")) headers.set("authorization", `Bearer ${env.HF_TOKEN}`);
    const wait = new AbortController();
    const timer = setTimeout(() => wait.abort(), HEADERS_MS);
    // The learner leaving (or Flamingo interrupted) also stops the request upstream.
    request.signal?.addEventListener?.("abort", () => wait.abort(), { once: true });
    try {
      const res = await fetcher(`${backend.url}${url.pathname}${url.search}`, {
        method: request.method,
        headers,
        body,
        redirect: "manual",
        signal: wait.signal,
      });
      clearTimeout(timer);
      if (UNAVAILABLE.has(res.status)) {
        last = res;
        continue;
      }
      const out = new Response(res.body, res);
      out.headers.set("x-flamingo-server", backend.name);
      if (backend.name !== preferred)
        out.headers.append("set-cookie", `${COOKIE}=${encodeURIComponent(backend.name)}; Path=/; Max-Age=3600; SameSite=Lax; Secure; HttpOnly`);
      return out;
    } catch (err) {
      clearTimeout(timer);
      if (request.signal?.aborted) throw err;
      last = null; // off, unreachable or too slow: the next one
    }
  }
  if (last) return new Response(last.body, last);
  return new Response("Flamingo se está despertando. Inténtalo en unos segundos.", {
    status: 503,
    headers: { "content-type": "text/plain; charset=utf-8", "retry-after": "10" },
  });
}
