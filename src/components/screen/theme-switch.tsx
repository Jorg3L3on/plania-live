"use client";

import { useSyncExternalStore } from "react";
import { NEXT_THEME, THEME_CHANGE_EVENT, THEME_KEY, THEME_LABEL, readThemeChoice, setThemeChoice, type ThemeChoice } from "@/lib/theme";
import { AutoThemeIcon, MoonIcon, SunIcon } from "./icons";

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_KEY || e.key === null) onChange();
  };
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** The owner's theme choice, «auto» on the server and during hydration. */
export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribe, readThemeChoice, () => "auto");
}

const ICON = { auto: AutoThemeIcon, day: SunIcon, night: MoonIcon } as const;

/** The header's theme pill: automático → día → noche. The page's look changes at once and the choice is kept. */
export function ThemeSwitch() {
  const choice = useThemeChoice();
  const Icon = ICON[choice];
  const next = NEXT_THEME[choice];
  return (
    <button
      type="button"
      className="lt-ctl icon"
      aria-label={`Tema: ${THEME_LABEL[choice]}. Cambiar a ${THEME_LABEL[next]}`}
      title={`Tema: ${THEME_LABEL[choice]}`}
      onClick={() => setThemeChoice(next)}
    >
      <Icon size={16} />
    </button>
  );
}
