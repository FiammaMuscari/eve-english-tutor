/**
 * "Instalar app": Chrome (Android and desktop) offers to install a PWA through the
 * beforeinstallprompt event, which can fire before React renders. Catch it at startup (main.tsx
 * imports this module first) and let the UI show its own button while it's available.
 */
import { useSyncExternalStore } from "react";

type InstallPrompt = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let deferred: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault(); // our button instead of the browser's mini banner
    deferred = event as InstallPrompt;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    notify();
  });
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

/** A function that opens the browser's install dialog, or null when installing isn't offered. */
export function useInstall() {
  const prompt = useSyncExternalStore(subscribe, () => deferred, () => null);
  if (!prompt) return null;
  return async () => {
    await prompt.prompt();
    await prompt.userChoice.catch(() => null);
    deferred = null; // a prompt can only be used once
    notify();
  };
}
