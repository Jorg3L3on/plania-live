/**
 * How old the last snapshot from Plania local is. Plania sends a heartbeat every 5 minutes
 * even without changes, so 10 minutes of silence means Plania local is off or offline.
 */
export const STALE_AFTER_MS = 10 * 60 * 1000;

export type Freshness =
  | { kind: "never" }
  | { kind: "fresh"; minutesAgo: number }
  | { kind: "stale"; since: Date };

export function freshness(lastSyncAt: Date | string | null | undefined, now: Date | number): Freshness {
  if (!lastSyncAt) return { kind: "never" };
  const last = new Date(lastSyncAt);
  if (Number.isNaN(last.getTime())) return { kind: "never" };
  const age = Math.max(0, Number(now) - last.getTime());
  if (age >= STALE_AFTER_MS) return { kind: "stale", since: last };
  return { kind: "fresh", minutesAgo: Math.floor(age / 60_000) };
}

/** «Foto de Plania hace X min» / «Plania local sin conexión desde las HH:MM». */
export function freshnessLabel(f: Freshness, timeZone?: string): string {
  switch (f.kind) {
    case "never":
      return "Aún no hay foto de Plania";
    case "fresh":
      return f.minutesAgo < 1 ? "Foto de Plania hace menos de 1 min" : `Foto de Plania hace ${f.minutesAgo} min`;
    case "stale":
      return `Plania local sin conexión desde las ${formatHourMinute(f.since, timeZone)}`;
  }
}

export function formatHourMinute(d: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat("es", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(d);
}
