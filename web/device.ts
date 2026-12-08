/**
 * Phones and tablets behave differently from computers in two ways that matter here:
 * - only one thing at a time can capture the microphone (Android's speech recognizer goes deaf
 *   if the page opens the mic too, e.g. to draw a level meter);
 * - they're too slow (and on mobile data) for Kokoro in the browser, so they use their own voice.
 */
export const isMobile =
  typeof navigator !== "undefined" &&
  ((navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile === true ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent));
