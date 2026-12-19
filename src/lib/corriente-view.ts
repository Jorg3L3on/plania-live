// How the Corriente screen draws what insight.ts derives: the ring and the bar strip of the last 24 hours, the seven
// ticks of a phone lane, the pager under the hero, the clock's date and the photo's age. Pure, so the tests call it
// without a browser; nothing here reads more than the snapshot already carries.
import { relativeTime } from "./freshness";
import type { RailColumn } from "./rail";

/** The seven stages, short enough for a 60px column; the full name goes in a title. */
export const STAGE_SHORT: Record<RailColumn, string> = {
  idea: "Idea",
  research: "Invest.",
  design: "Diseño",
  plan: "Plan",
  list: "Lista",
  build: "Constr.",
  review: "Revisión",
};

/** The five idea stages, short, for the «Ideas en camino» numerals. */
export const IDEA_STAGE_SHORT = { idea: "Idea", research: "Invest.", design: "Diseño", planning: "Plan", ready: "Lista" } as const;

export type Ring = { total: number; activeHours: number; fraction: number };

/** The ring: every event of the last 24 hours in its middle, and an arc as long as the share of hours that had any. */
export function ringOf(hours: number[]): Ring {
  const total = hours.reduce((n, v) => n + v, 0);
  const activeHours = hours.filter((v) => v > 0).length;
  return { total, activeHours, fraction: hours.length ? activeHours / hours.length : 0 };
}

export type StripBar = { value: number; height: number; opacity: number; peak: boolean };
export type Strip = { bars: StripBar[]; peak: number | null; total: number };

/**
 * Twenty-four hourly counts as twelve two-hour bars, oldest first. An empty bar keeps a 10% stub; a lit one is as tall
 * as its share of the busiest, and fainter the quieter it is. `peak` indexes the busiest bar (the latest on a tie).
 */
export function stripOf(hours: number[]): Strip {
  const pairs: number[] = [];
  for (let i = 0; i < hours.length; i += 2) pairs.push((hours[i] ?? 0) + (hours[i + 1] ?? 0));
  const max = Math.max(0, ...pairs);
  const total = pairs.reduce((n, v) => n + v, 0);
  const peak = total ? pairs.lastIndexOf(max) : null;
  const bars = pairs.map((value, i) => {
    if (value === 0) return { value, height: 10, opacity: 1, peak: false };
    const share = value / max;
    return { value, height: Math.max(18, Math.round(share * 100)), opacity: i === peak ? 1 : Math.round((0.5 + 0.35 * share) * 100) / 100, peak: i === peak };
  });
  return { bars, peak, total };
}

export type Tick = "you" | "on" | "dim" | "";

/** A phone lane's seven ticks: amber where something waits on the owner, lit where an agent works, faint with work. */
export function tickOf(cell: { count: number; agent: unknown; you: unknown[] }): Tick {
  if (cell.you.length > 0) return "you";
  if (cell.agent) return "on";
  if (cell.count > 0) return "dim";
  return "";
}

/** How many marks the pager under the hero shows: one per thing that waits, at most `max`; none for a single one. */
export function pagerMarks(count: number, max = 6): number {
  return count > 1 ? Math.min(count, max) : 0;
}

/** «Vie, 18 dic»: the clock's date in the viewer's time zone. */
export function clockDate(now: number, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat("es", { weekday: "short", day: "numeric", month: "short", timeZone }).formatToParts(now);
  const get = (type: string) => (parts.find((p) => p.type === type)?.value ?? "").replace(".", "");
  const weekday = get("weekday");
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${get("day")} ${get("month")}`;
}

/** «foto de hace 2 min», «foto de ahora mismo»; nothing before the first sync. */
export function photoAge(syncAt: number | null, now: number): string | null {
  if (syncAt === null) return null;
  const rel = relativeTime(new Date(syncAt), now);
  return rel === "ahora" ? "foto de ahora mismo" : `foto de ${rel}`;
}

/** The phone's «En marcha» shows two runs; the rest is one quiet line: «y Leo en LT-15», «y 3 más». */
export function runsOverflow(rest: { agent: string; task_key: string }[]): string | null {
  if (rest.length === 0) return null;
  if (rest.length === 1) return `y ${rest[0]!.agent} en ${rest[0]!.task_key}`;
  return `y ${rest.length} más`;
}
