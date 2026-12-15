"use client";

import { useSyncExternalStore } from "react";
import { formatHourMinute, formatWhen, relativeTime } from "@/lib/freshness";

/** A clock that ticks every 30 s on the client and is `null` during server render. */
function subscribeClock(onChange: () => void) {
  const id = setInterval(onChange, 30_000);
  return () => clearInterval(id);
}
const roundedNow = () => Math.floor(Date.now() / 30_000) * 30_000;
function useNow(): number | null {
  return useSyncExternalStore(subscribeClock, roundedNow, () => null);
}

/**
 * «HH:MM» in the viewer's time zone (blank during server render, so there is no hydration
 * mismatch). With `withDate`, a time that isn't from today also shows its date.
 */
export function LocalTime({ iso, withDate = false }: { iso: string; withDate?: boolean }) {
  const now = useNow();
  const d = new Date(iso);
  const text = now === null ? "\u00a0" : withDate ? formatWhen(d, now) : formatHourMinute(d);
  return <time dateTime={iso}>{text}</time>;
}

/** «hace 3 min», kept current; the exact local date and time on hover. */
export function RelativeTime({ iso }: { iso: string }) {
  const now = useNow();
  const d = new Date(iso);
  return (
    <time dateTime={iso} title={now === null ? undefined : formatWhen(d, now)}>
      {now === null ? " " : relativeTime(d, now)}
    </time>
  );
}
