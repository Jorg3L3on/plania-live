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
 * «Foto de Plania hace X min» in grey, or after 10 minutes without a sync
 * «Plania local sin conexión desde las HH:MM» in orange. Rendered in the browser so the
 * hour is in the viewer's time zone; it ticks on its own between the 20 s refreshes.
 */
export function SyncStatus({ lastSyncAt }: { lastSyncAt: string | null }) {
  const tick = useSyncExternalStore(subscribe, getTick, getServerTick);
  if (tick === null) return <p className="h-5 text-sm" aria-hidden />;

  const f = freshness(lastSyncAt, tick * TICK_MS);
  return (
    <p
      className={cn("h-5 text-sm", f.kind === "stale" ? "font-medium text-te-toca" : "text-muted-foreground")}
      role={f.kind === "stale" ? "status" : undefined}
    >
      {freshnessLabel(f)}
    </p>
  );
}
