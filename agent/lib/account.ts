/**
 * Sign-in with Google, optional. A visitor already has their own progress, kept under the random
 * id of their device (store.ts). Signing in ties that progress to their Google account, so the
 * same account on another device opens the same progress; nothing is lost on the way in.
 *
 * - The app gets an ID token from Google's own button and posts it here.
 * - The server asks Google whether the token is real and was issued for THIS app (its client id).
 * - The account (a hash of Google's user id, never the email) points at one learner id: the
 *   device's own on the first sign-in, the same one on every later sign-in.
 *
 * Off until GOOGLE_CLIENT_ID is set: without it the app shows no sign-in at all.
 */
import { createHash, randomUUID } from "node:crypto";
import { GUEST, readDoc, updateData, writeDoc } from "./store";

export const googleClientId = () => (process.env.GOOGLE_CLIENT_ID ?? "").trim();

export type GoogleUser = { sub: string; name: string };

/** Asks Google about an ID token. Null unless it is valid, unexpired and meant for this app. */
export async function verifyGoogle(credential: unknown, clientId: string, fetcher: typeof fetch = fetch): Promise<GoogleUser | null> {
  if (typeof credential !== "string" || credential.length < 20 || credential.length > 4096 || !clientId) return null;
  try {
    // In the body, not the address: tokens don't belong in URLs (they end up in logs).
    const res = await fetcher("https://oauth2.googleapis.com/tokeninfo", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ id_token: credential }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const t = (await res.json()) as Record<string, unknown>;
    if (t.aud !== clientId) return null; // a token made for another app
    if (t.iss !== "accounts.google.com" && t.iss !== "https://accounts.google.com") return null;
    if (!(Number(t.exp) * 1000 > Date.now())) return null;
    if (typeof t.sub !== "string" || !t.sub) return null;
    const name = String(t.given_name ?? t.name ?? "").replace(/[^\p{L}\p{M}' -]/gu, "").trim().slice(0, 40);
    return { sub: t.sub, name };
  } catch {
    return null;
  }
}

/** Where an account's pointer lives: a hash, so storage never holds Google ids or emails. */
export const accountPath = (sub: string) => `accounts/${createHash("sha256").update(`google:${sub}`).digest("hex").slice(0, 40)}.json`;

/**
 * The learner id of an account. The first sign-in adopts the device's own progress (what they did
 * before signing in stays theirs); later ones, on any device, get that same id back.
 */
export async function learnerOfAccount(user: GoogleUser, deviceLearner: string): Promise<string> {
  const path = accountPath(user.sub);
  const known = (await readDoc<{ learner?: string }>(path))?.learner;
  if (known) return known;
  const learner = deviceLearner === GUEST ? randomUUID() : deviceLearner;
  await writeDoc(path, { learner, since: new Date().toISOString() });
  return learner;
}

/** Flamingo knows the name they signed in with (once: a later "call me…" in a chat still wins). */
export async function rememberName(learner: string, name: string) {
  if (!name) return;
  await updateData((data) => {
    if (!data.profile.some((f) => /\bname is\b/i.test(f))) data.profile.unshift(`Their name is ${name}.`);
  }, learner);
}
