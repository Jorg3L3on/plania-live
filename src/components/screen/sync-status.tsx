"use client";

import { useSyncExternalStore } from "react";
import { freshness, freshnessLabel } from "@/lib/freshness";
import { cn } from "@/lib/utils";

const TICK_MS = 15_000;

function subscribe(onChange: () => void) {
  const id = window.setInterval(onChange, TICK_MS);
  return () => window.clearInterval(id);
}
const getTick = () => Math.floor(Date.now() / TICK_MS);
const getServerTick = () => null;

/**
 * Plania's live clock, for Light: the violet light and «Foto de Plania hace X min», or after 10 minutes without a
 * sync the amber light and «Plania local sin conexión desde las HH:MM». Rendered in the browser so the hour is in
 * the viewer's time zone; it ticks on its own between the 20 s refreshes.
 */
export function SyncStatus({ lastSyncAt }: { lastSyncAt: string | null }) {
  const tick = useSyncExternalStore(subscribe, getTick, getServerTick);
  if (tick === null) return <span className="cor-clock" aria-hidden />;

  const f = freshness(lastSyncAt, tick * TICK_MS);
  const stale = f.kind !== "fresh";
  return (
    <span className={cn("cor-clock", stale && "stale")} role={f.kind === "stale" ? "status" : undefined}>
      <span aria-hidden className={cn("cor-live", stale && "stale")} />
      {freshnessLabel(f)}
    </span>
  );
}
