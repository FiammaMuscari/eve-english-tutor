/**
 * Light or dark, as the learner chooses (Ajustes → Tema). The app is light unless they pick dark,
 * or "automático" to follow the phone. Applied before the first paint (main.tsx imports this
 * first), so there's no flash of the wrong colors.
 */
const KEY = "flamingo.theme";
export type Theme = "light" | "dark" | "auto";

export function getTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    return t === "dark" || t === "auto" ? t : "light";
  } catch {
    return "light";
  }
}

function apply(theme: Theme) {
  const dark = theme === "dark" || (theme === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  // The browser's own bars (Safari's, Android's status bar) take the page's color.
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.remove();
  const meta = document.createElement("meta");
  meta.name = "theme-color";
  meta.content = dark ? "#171214" : "#f2e8d8";
  document.head.appendChild(meta);
}

export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* this visit only */
  }
  apply(theme);
}

if (typeof document !== "undefined") {
  apply(getTheme());
  matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => getTheme() === "auto" && apply("auto"));
}
