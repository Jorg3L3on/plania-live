/**
 * Whether Plania local went quiet. Plania picks its own rhythm (every 30 s while it works, up to 60 min apart while
 * idle) and every snapshot says by when the next one comes (`next_beat_by`, stored on Light's clock as
 * `sync_state.next_beat_by`). Only Plania can tell idle from down, so the photo turns old once that time has passed
 * plus a grace: a minute while the beat is short, a few while it is long.
 */
export const GRACE_SHORT_MS = 60 * 1000;
export const GRACE_LONG_MS = 5 * 60 * 1000;
/** A promised gap up to this long counts as Plania working: the short grace. */
const SHORT_GAP_MS = 5 * 60 * 1000;
/** Without a promise (a snapshot from before contract v2): the old rule, 10 minutes of silence. */
export const STALE_AFTER_MS = 10 * 60 * 1000;

type When = Date | string | number | null | undefined;
const timeOf = (d: When): number | null => {
  if (d === null || d === undefined) return null;
  const t = new Date(d).getTime();
  return Number.isNaN(t) ? null : t;
};

/** The longest gap Light takes from a promise: a wrong or far `next_beat_by` must not hide a silent Plania for long. */
export const MAX_PROMISE_MS = 2 * 3_600_000;

/**
 * When the next snapshot should land, on Light's clock: `now` plus the gap Plania promised. The gap comes from the
 * snapshot's own two times, so a skew between the Mac's clock and Light's does not move it.
 */
export function nextBeatAt(snap: { sent_at: string; next_beat_by: string }, now: Date): Date {
  const gap = Date.parse(snap.next_beat_by) - Date.parse(snap.sent_at);
  return new Date(now.getTime() + Math.min(MAX_PROMISE_MS, Math.max(0, Number.isFinite(gap) ? gap : 0)));
}

/** When the photo turns old: the promised next beat plus its grace, or 10 minutes after the last sync. */
export function staleAt(lastSyncAt: When, nextBeatBy?: When): Date | null {
  const last = timeOf(lastSyncAt);
  if (last === null) return null;
  const due = timeOf(nextBeatBy);
  if (due === null || due < last) return new Date(last + STALE_AFTER_MS);
  return new Date(due + (due - last <= SHORT_GAP_MS ? GRACE_SHORT_MS : GRACE_LONG_MS));
}

export type Freshness =
  | { kind: "never" }
  | { kind: "fresh"; minutesAgo: number }
  | { kind: "stale"; since: Date };

export function freshness(lastSyncAt: When, now: Date | number, nextBeatBy?: When): Freshness {
  const last = timeOf(lastSyncAt);
  if (last === null || !lastSyncAt) return { kind: "never" };
  const until = staleAt(last, nextBeatBy)!;
  if (Number(now) >= until.getTime()) return { kind: "stale", since: new Date(last) };
  return { kind: "fresh", minutesAgo: Math.floor(Math.max(0, Number(now) - last) / 60_000) };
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
