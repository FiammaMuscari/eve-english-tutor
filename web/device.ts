import { useEffect } from "react";

/**
 * Phones and tablets behave differently from computers in two ways that matter here:
 * - only one thing at a time can capture the microphone (Android's speech recognizer goes deaf
 *   if the page opens the mic too, e.g. to draw a level meter);
 * - their screen turns off after a few seconds without touches, even mid-conversation.
 */
export const isMobile =
  typeof navigator !== "undefined" &&
  ((navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile === true ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent));

/** iPhone and iPad (an iPad says it's a Mac, but has a touch screen). */
export const isIOS =
  typeof navigator !== "undefined" &&
  (/iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1));

/**
 * Keeps the screen on while `on` (a conversation or a practice is going): you talk instead of
 * touching the screen, and a phone would otherwise lock mid-sentence. Re-acquired when you come
 * back to the tab; a no-op where the browser has no Wake Lock (older Safari, Firefox).
 */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    const wl = (navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> } })
      .wakeLock;
    if (!on || !wl) return;
    let lock: { release(): Promise<void> } | null = null;
    let alive = true;
    const take = () => {
      if (document.visibilityState !== "visible") return;
      wl.request("screen")
        .then((l) => (alive ? (lock = l) : void l.release()))
        .catch(() => {}); // low battery, or not allowed: the screen just behaves as usual
    };
    take();
    document.addEventListener("visibilitychange", take);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", take);
      void lock?.release().catch(() => {});
    };
  }, [on]);
}
