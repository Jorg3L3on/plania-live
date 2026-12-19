/**
 * Light's two themes. `html[data-theme]` always holds the resolved theme ("night" or "day"), set before the first
 * paint by THEME_SCRIPT (inlined in the root layout with the request's CSP nonce): the owner's choice from
 * localStorage, else the system's `prefers-color-scheme`, which it keeps following while the choice is «automático».
 * The header's switch (components/screen/theme-switch.tsx) cycles automático → día → noche and calls `applyTheme`.
 * The tokens for each theme are in src/app/light.css.
 */

export type ThemeChoice = "auto" | "day" | "night";
export type Theme = "day" | "night";

export const THEME_KEY = "lt-theme";
/** The flat floor colour of each theme (light.css --bg-base): the browser's chrome and the installed app's bars. */
export const THEME_COLOR: Record<Theme, string> = { night: "#0a1022", day: "#eef2fa" };
export const THEME_CHANGE_EVENT = "light:theme";

const LIGHT_QUERY = "(prefers-color-scheme: light)";

/**
 * Runs in <head> while the page is parsed. Small, dependency-free and wrapped in try: a blocked localStorage must
 * never stop the page. Keep its logic in step with `resolveTheme` below.
 */
export const THEME_SCRIPT = `(function(){try{var d=document.documentElement,q=matchMedia("${LIGHT_QUERY}");var f=function(){var c=null;try{c=localStorage.getItem("${THEME_KEY}")}catch(e){}d.setAttribute("data-theme",c==="day"||c==="night"?c:q.matches?"day":"night")};f();q.addEventListener("change",f)}catch(e){}})()`;

export function readThemeChoice(): ThemeChoice {
  try {
    const c = localStorage.getItem(THEME_KEY);
    return c === "day" || c === "night" ? c : "auto";
  } catch {
    return "auto";
  }
}

export function resolveTheme(choice: ThemeChoice, prefersLight: boolean): Theme {
  return choice === "auto" ? (prefersLight ? "day" : "night") : choice;
}

/** Puts the stored (or given) choice on the page: `data-theme` and the browser's theme colour. Client only. */
export function applyTheme(choice: ThemeChoice = readThemeChoice()): Theme {
  const theme = resolveTheme(choice, window.matchMedia(LIGHT_QUERY).matches);
  document.documentElement.setAttribute("data-theme", theme);
  // The layout ships one theme-color per scheme; an explicit choice wins over the system's.
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const media = meta.getAttribute("media") ?? "";
    const own: Theme = media.includes("light") ? "day" : media.includes("dark") ? "night" : theme;
    meta.setAttribute("content", THEME_COLOR[choice === "auto" ? own : theme]);
  }
  return theme;
}

/** Stores the owner's choice and applies it. «auto» forgets it, so the system decides again. */
export function setThemeChoice(choice: ThemeChoice): void {
  try {
    if (choice === "auto") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch {
    // Private mode without storage: the choice holds for this page only.
  }
  applyTheme(choice);
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

export const NEXT_THEME: Record<ThemeChoice, ThemeChoice> = { auto: "day", day: "night", night: "auto" };
export const THEME_LABEL: Record<ThemeChoice, string> = { auto: "automático", day: "día", night: "noche" };
