"use client";

import { formatHourMinute, freshness } from "@/lib/freshness";
import { useNow } from "./clock";
import { usePulse } from "./pulse-store";

/**
 * The header's sync pill: a green light and «Al día · hace 40 s» (on a phone just «40 s»), or after 10 minutes
 * without a sync the red light and «Sin conexión desde las HH:MM». It reads the tab's own pulse, so it stays true
 * between page renders; one ring leaves the light each time a snapshot with changes lands.
 */
export function SyncStatus({ lastSyncAt }: { lastSyncAt: number | null }) {
  const now = useNow(5_000);
  const pulse = usePulse();
  if (now === null) return <span className="lt-ctl static cor-clock" aria-hidden />;

  const at = Math.max(lastSyncAt ?? 0, pulse.sync ?? 0) || null;
  const f = freshness(at === null ? null : new Date(at), now);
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
export function StaleBanner({ lastSyncAt }: { lastSyncAt: number | null }) {
  const now = useNow(15_000);
  const pulse = usePulse();
  const at = Math.max(lastSyncAt ?? 0, pulse.sync ?? 0) || null;
  if (now === null || at === null) return null;
  const f = freshness(new Date(at), now);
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
