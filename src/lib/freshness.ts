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

function dayKey(d: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone }).format(d);
}

/** «14:05» today; «12 dic, 14:05» another day this year; «12 dic 2025, 14:05» before that. */
export function formatWhen(d: Date, now: Date | number, timeZone?: string): string {
  const time = formatHourMinute(d, timeZone);
  const today = new Date(now);
  if (dayKey(d, timeZone) === dayKey(today, timeZone)) return time;
  const sameYear = dayKey(d, timeZone).slice(0, 4) === dayKey(today, timeZone).slice(0, 4);
  const date = new Intl.DateTimeFormat("es", {
    day: "numeric",
    month: "short",
    year: sameYear ? undefined : "numeric",
    timeZone,
  })
    .format(d)
    .replace(".", "");
  return `${date}, ${time}`;
}

/** «ahora», «hace 3 min», «hace 2 h», «hace 4 días» (a future time from clock skew reads «ahora»). */
export function relativeTime(d: Date, now: Date | number): string {
  const s = Math.floor((Number(now) - d.getTime()) / 1000);
  if (s < 60) return "ahora";
  const m = Math.floor(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `hace ${h} h`;
  const days = Math.floor(h / 24);
  return days === 1 ? "hace 1 día" : `hace ${days} días`;
}
