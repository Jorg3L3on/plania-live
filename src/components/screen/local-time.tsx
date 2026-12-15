"use client";

import { formatHourMinute, formatWhen, relativeTime } from "@/lib/freshness";
import { STUCK_RUN_MS, elapsedClock, shortAge } from "@/lib/insight";
import { useNow } from "./clock";

/**
 * «HH:MM» in the viewer's time zone (blank during server render, so there is no hydration
 * mismatch). With `withDate`, a time that isn't from today also shows its date.
 */
export function LocalTime({ iso, withDate = false }: { iso: string; withDate?: boolean }) {
  const now = useNow();
  const d = new Date(iso);
  const text = now === null ? " " : withDate ? formatWhen(d, now) : formatHourMinute(d);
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

/** «12 min», «3 h», «4 d»: the short age of feeds and lanes. */
export function ShortAge({ iso }: { iso: string }) {
  const now = useNow();
  const d = new Date(iso);
  return (
    <time dateTime={iso} title={now === null ? undefined : formatWhen(d, now)}>
      {now === null ? " " : shortAge(d, now)}
    </time>
  );
}

/** A running agent's clock, to the second: «42:07», then «2 h 05 min». Red once it passes what looks stuck. */
export function Elapsed({ since, label, className }: { since: string; label: string; className?: string }) {
  const now = useNow(1000);
  const start = new Date(since).getTime();
  const slow = now !== null && now - start > STUCK_RUN_MS;
  return (
    <span role="timer" aria-label={label} className={[className, slow && "slow"].filter(Boolean).join(" ")}>
      {now === null ? " " : elapsedClock(start, now)}
    </span>
  );
}

/** «lunes 15 dic», in the viewer's time zone. */
export function TodayLabel() {
  const now = useNow(60_000);
  if (now === null) return null;
  return <>{" · " + new Intl.DateTimeFormat("es", { weekday: "long", day: "numeric", month: "short" }).format(now).replace(".", "")}</>;
}
