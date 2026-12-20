"use client";

import { formatHourMinute, freshness } from "@/lib/freshness";
import { useNow } from "./clock";
import { usePulse } from "./pulse-store";

/**
 * The header's sync pill: a green light and «Al día · hace 40 s» (on a phone just «40 s»), or once the time Plania
 * promised for its next sync has passed (plus a grace) the red light and «Sin conexión desde las HH:MM». It reads the tab's own pulse, so it stays true
 * between page renders; one ring leaves the light each time a snapshot with changes lands.
 */
/** The newer of the page's snapshot and the tab's pulse, with the promise that came with it. */
function latest(lastSyncAt: number | null, dueAt: number | null, pulse: { sync: number | null; due: number | null }) {
  if ((pulse.sync ?? 0) > (lastSyncAt ?? 0)) return { at: pulse.sync, due: pulse.due };
  return { at: lastSyncAt, due: dueAt };
}

export function SyncStatus({ lastSyncAt, dueAt }: { lastSyncAt: number | null; dueAt: number | null }) {
  const now = useNow(5_000);
  const pulse = usePulse();
  if (now === null) return <span className="lt-ctl static cor-clock" aria-hidden />;

  const { at, due } = latest(lastSyncAt, dueAt, pulse);
  const f = freshness(at, now, due);
  if (f.kind === "never") return <span className="lt-ctl static cor-clock">Aún no hay foto</span>;
  if (f.kind === "stale") {
    return (
      <span className="lt-ctl static cor-clock stale" role="status">
        <span aria-hidden className="cor-live stale" />
        <span className="lt-wide">Sin conexión desde las {formatHourMinute(f.since)}</span>
        <span className="lt-narrow">{formatHourMinute(f.since)}</span>
      </span>
    );
  }
  const seconds = Math.max(0, Math.floor((now - (at ?? now)) / 1000));
  const ago = seconds < 60 ? `${Math.max(5, Math.floor(seconds / 5) * 5)} s` : `${f.minutesAgo} min`;
  return (
    <span className="lt-ctl static cor-clock">
      <span aria-hidden className="cor-live">
        {pulse.beat > 0 && <span key={pulse.beat} className="lt-ring" />}
      </span>
      <span className="lt-wide">Al día · hace {ago}</span>
      <span className="lt-narrow">{ago}</span>
    </span>
  );
}

/** The line under the header while the photo is old: since when, and that Light keeps checking. */
export function StaleBanner({ lastSyncAt, dueAt }: { lastSyncAt: number | null; dueAt: number | null }) {
  const now = useNow(15_000);
  const pulse = usePulse();
  const { at, due } = latest(lastSyncAt, dueAt, pulse);
  if (now === null || at === null) return null;
  const f = freshness(at, now, due);
  if (f.kind !== "stale") return null;
  return (
    <div role="status" className="cor-notice lt-banner">
      <span className="cor-label bad">Foto antigua</span>
      <span>
        Lo que ves es de las {formatHourMinute(f.since)}. Puede que el Mac duerma o esté sin red; Light vuelve a comprobar
        cada minuto y se pone al día sola en cuanto Plania sincronice.
      </span>
    </div>
  );
}
