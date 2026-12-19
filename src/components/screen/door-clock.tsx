"use client";

import { formatHourMinute } from "@/lib/freshness";
import { useNow } from "./clock";

/** «Vie, 18 dic» in the viewer's time zone. */
function dayLabel(now: number): string {
  const text = new Intl.DateTimeFormat("es", { weekday: "short", day: "numeric", month: "short" }).format(now).replaceAll(".", "");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The sign-in door's large thin clock, local time, with the date under it. Blank during server render. */
export function DoorClock() {
  const now = useNow(10_000);
  return (
    <div className="lt-door-clock">
      <time className="cor-figure big" dateTime={now === null ? undefined : new Date(now).toISOString()}>
        {now === null ? " " : formatHourMinute(new Date(now))}
      </time>
      <span className="lt-cap">{now === null ? " " : dayLabel(now)}</span>
    </div>
  );
}
