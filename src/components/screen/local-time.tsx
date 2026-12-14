"use client";

import { useSyncExternalStore } from "react";
import { formatHourMinute } from "@/lib/freshness";

const noop = () => () => {};

/** «HH:MM» in the viewer's time zone (blank during server render, so there is no hydration mismatch). */
export function LocalTime({ iso }: { iso: string }) {
  const onClient = useSyncExternalStore(noop, () => true, () => false);
  return <time dateTime={iso}>{onClient ? formatHourMinute(new Date(iso)) : "\u00a0"}</time>;
}
