/**
 * Sign-in with Google, optional (agent/lib/account.ts). Without it everything works as before:
 * each device has its own progress. Signing in ties that progress to the account, so the same
 * account on another phone opens the same progress.
 *
 * The button is Google's own (Google Identity Services); it only shows when the server has a
 * client id configured.
 */
import { useEffect, useRef, useState } from "react";
import { tr } from "./i18n";
import { adoptLearner, forgetLearner, learning } from "./learner";

const KEY = "flamingo.account";
type Signed = { name: string };
type Gsi = {
  accounts: {
    id: {
      initialize(options: { client_id: string; callback: (r: { credential?: string }) => void; auto_select?: boolean }): void;
      renderButton(el: HTMLElement, options: Record<string, unknown>): void;
      disableAutoSelect(): void;
    };
  };
};

const saved = (): Signed | null => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Signed | null;
    return raw && typeof raw.name === "string" ? raw : null;
  } catch {
    return null;
  }
};

let config: Promise<string> | null = null;
/** The app's Google client id, or "" when sign-in isn't set up. Asked once. */
const clientId = () =>
  (config ??= fetch("/eve/v1/flamingo/account")
    .then((r) => (r.ok ? (r.json() as Promise<{ googleClientId?: string }>) : { googleClientId: "" }))
    .then((c) => c.googleClientId ?? "")
    .catch(() => ""));

let script: Promise<Gsi | null> | null = null;
const loadGoogle = () =>
  (script ??= new Promise<Gsi | null>((resolve) => {
    const have = () => (window as unknown as { google?: Gsi }).google ?? null;
    if (have()) return resolve(have());
    const tag = document.createElement("script");
    tag.src = "https://accounts.google.com/gsi/client";
    tag.async = true;
    tag.onload = () => resolve(have());
    tag.onerror = () => resolve(null); // blocked or offline: no button, the app goes on
    document.head.appendChild(tag);
  }));

/** "Continuar con Google", or who is signed in and a way out. Renders nothing when sign-in is off. */
export function Account({ title }: { title?: string }) {
  const [signed, setSigned] = useState<Signed | null>(saved);
  const [id, setId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const slot = useRef<HTMLDivElement>(null);

  useEffect(() => void clientId().then(setId), []);

  useEffect(() => {
    if (!id || signed) return;
    let alive = true;
    void loadGoogle().then((google) => {
      if (!alive || !google || !slot.current) return;
      google.accounts.id.initialize({
        client_id: id,
        callback: (r) => {
          if (!r.credential) return;
          setBusy(true);
          setError("");
          fetch("/eve/v1/flamingo/sign-in", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ credential: r.credential }),
          })
            .then(async (res) => {
              const body = (await res.json()) as { learner?: string; name?: string; error?: string };
              if (!res.ok || !body.learner) throw new Error(body.error ?? tr("No se pudo iniciar sesión."));
              localStorage.setItem(KEY, JSON.stringify({ name: body.name ?? "" }));
              // This device now uses the account's progress (its own, on a first sign-in).
              if (adoptLearner(body.learner)) location.reload();
              else setSigned({ name: body.name ?? "" });
            })
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false));
        },
      });
      google.accounts.id.renderButton(slot.current, { theme: "outline", size: "large", shape: "pill", text: "continue_with", locale: learning === "es" ? "en" : "es" });
    });
    return () => {
      alive = false;
    };
  }, [id, signed]);

  if (!id) return null;
  const heading = title ? <h3 className="settings-title">{title}</h3> : null;
  if (signed)
    return (
      <>
      {heading}
      <div className="account">
        <span className="account-name">👋 {signed.name ? `${tr("Hola")}, ${signed.name}` : tr("Sesión iniciada")}</span>
        <button
          type="button"
          className="account-out"
          onClick={() => {
            (window as unknown as { google?: Gsi }).google?.accounts.id.disableAutoSelect();
            localStorage.removeItem(KEY);
            forgetLearner(); // the next person on this device starts their own progress
            location.reload();
          }}
        >
          {tr("Cerrar sesión")}
        </button>
      </div>
      </>
    );
  return (
    <>
      {heading}
      <div className="account">
        <div ref={slot} className="account-google" aria-busy={busy || undefined} />
        {error && <span className="account-error">{error}</span>}
      </div>
    </>
  );
}
