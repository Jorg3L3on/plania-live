"use client";

import { useSyncExternalStore } from "react";

// When the owner last looked, kept in this browser only (never sent anywhere): the hero's «desde tu última visita»
// and the feed's new rows are measured from it. A visit ends when the tab is hidden; the next one starts from there.
const KEY = "light:seen";
const AWAY_MS = 5 * 60_000;

let since: number | null | undefined;
const listeners = new Set<() => void>();

function start(): number | null {
  if (since !== undefined) return since;
  try {
    const stored = Number(localStorage.getItem(KEY));
    since = Number.isFinite(stored) && stored > 0 ? stored : null;
  } catch {
    since = null;
  }
  let hiddenAt = 0;
  const stamp = () => {
    hiddenAt = Date.now();
    try {
      localStorage.setItem(KEY, String(hiddenAt));
    } catch {
      // Private mode: no briefing, nothing else breaks.
    }
  };
  window.addEventListener("pagehide", stamp);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") return stamp();
    // Back after a while: that absence is the new «since».
    if (hiddenAt && Date.now() - hiddenAt > AWAY_MS) {
      since = hiddenAt;
      for (const l of listeners) l();
    }
  });
  return since;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** When the previous visit ended, or `null` on the server, on a first visit, or without storage. */
export function useLastSeen(): number | null {
  return useSyncExternalStore(subscribe, start, () => null);
}

const never = () => () => {};
/** `false` on the server and while hydrating, `true` after: for what only the browser knows. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
}
