"use client";

import { useSyncExternalStore } from "react";

// One subscribe function per period, so React keeps a single interval for every component on the same beat.
const subscribers = new Map<number, (onChange: () => void) => () => void>();

function subscriberFor(every: number) {
  let subscribe = subscribers.get(every);
  if (!subscribe) {
    subscribe = (onChange) => {
      // A hidden tab does not tick; coming back to it catches up at once.
      const tick = () => document.visibilityState === "visible" && onChange();
      const id = window.setInterval(tick, every);
      document.addEventListener("visibilitychange", tick);
      return () => {
        window.clearInterval(id);
        document.removeEventListener("visibilitychange", tick);
      };
    };
    subscribers.set(every, subscribe);
  }
  return subscribe;
}

const serverNow = () => null;

/** The current time rounded down to `every` ms, or `null` while rendering on the server (so nothing mismatches). */
export function useNow(every = 30_000): number | null {
  return useSyncExternalStore(subscriberFor(every), () => Math.floor(Date.now() / every) * every, serverNow);
}
