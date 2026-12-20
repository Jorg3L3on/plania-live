"use client";

import { useSyncExternalStore } from "react";

/**
 * What the open tab knows from its last pulse. `due` is by when the next snapshot should land (Plania's promise);
 * `beat` goes up each time a snapshot with changes lands.
 */
export type PulseState = { sync: number | null; due: number | null; waiting: number; beat: number };

let state: PulseState = { sync: null, due: null, waiting: 0, beat: 0 };
const EMPTY: PulseState = state;
const listeners = new Set<() => void>();

export function setPulse(next: Partial<PulseState>) {
  const merged = { ...state, ...next };
  if (merged.sync === state.sync && merged.due === state.due && merged.waiting === state.waiting && merged.beat === state.beat) return;
  state = merged;
  for (const l of listeners) l();
}
export const getPulse = () => state;

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function usePulse(): PulseState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => EMPTY,
  );
}

/** The composer says an idea was left: the pulse runs fast for a while so Plania's answer shows up quickly. */
export const IDEA_LEFT_EVENT = "light:idea-left";
/** The phone's tab bar asks the page's composer to open. */
export const COMPOSE_EVENT = "light:compose";
