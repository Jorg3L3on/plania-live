/**
 * Pure helpers for the Salud page and the vitals reporter: the heartbeat strip, web-vitals ratings, the free-tier
 * gauges' order and wording, and which route pattern a path reports under. No server or browser imports, so the
 * client bundle can use `vitalRouteOf` and vitest runs everything without a database.
 */

// ---------------------------------------------------------------------------
// Heartbeat
// ---------------------------------------------------------------------------

export type BeatTick = { at: number; state: "ok" | "none" | "bad" };
export type BeatSummary = {
  ticks: BeatTick[];
  /** Buckets with at least one stored snapshot. */
  beaten: number;
  total: number;
  /** Refused sync requests over the window. */
  rejected: number;
  /** Accepted snapshots over the window. */
  syncs: number;
  /** Longest run of buckets without a stored snapshot, in minutes (0 when there is none). */
  longestGapMin: number;
};

const DAY_MS = 86_400_000;

/**
 * One tick per bucket over the last 24 h, oldest first, ending with the bucket `now` falls in. A bucket with a refused
 * request is «bad» even if a later request in it went through: the strip is there to show refusals.
 */
export function summarizeBeats(
  beats: { bucket: Date | number; syncs: number; rejected: number }[],
  now: number,
  bucketMs: number,
): BeatSummary {
  const total = Math.round(DAY_MS / bucketMs);
  const last = Math.floor(now / bucketMs) * bucketMs;
  const first = last - (total - 1) * bucketMs;
  const byBucket = new Map<number, { syncs: number; rejected: number }>();
  for (const b of beats) {
    const at = Math.floor(Number(new Date(b.bucket)) / bucketMs) * bucketMs;
    if (at < first || at > last) continue;
    const prev = byBucket.get(at) ?? { syncs: 0, rejected: 0 };
    byBucket.set(at, { syncs: prev.syncs + b.syncs, rejected: prev.rejected + b.rejected });
  }
  const ticks: BeatTick[] = [];
  let beaten = 0;
  let rejected = 0;
  let syncs = 0;
  let run = 0;
  let longest = 0;
  for (let i = 0; i < total; i++) {
    const at = first + i * bucketMs;
    const b = byBucket.get(at);
    const state: BeatTick["state"] = b && b.rejected > 0 ? "bad" : b && b.syncs > 0 ? "ok" : "none";
    if (b) {
      rejected += b.rejected;
      syncs += b.syncs;
    }
    if (b && b.syncs > 0) {
      beaten++;
      run = 0;
    } else {
      run++;
      longest = Math.max(longest, run);
    }
    ticks.push({ at, state });
  }
  return { ticks, beaten, total, rejected, syncs, longestGapMin: Math.round((longest * bucketMs) / 60_000) };
}

const nf = new Intl.NumberFormat("es");

/** «287 de 288 latidos · 1 rechazado». */
export function beatLine(s: Pick<BeatSummary, "beaten" | "total" | "rejected">): string {
  const parts = [`${nf.format(s.beaten)} de ${nf.format(s.total)} latidos`];
  if (s.rejected > 0) parts.push(s.rejected === 1 ? "1 rechazado" : `${nf.format(s.rejected)} rechazados`);
  return parts.join(" · ");
}

/** The chart's accessible name: every number the strip shows. */
export function beatLabel(s: BeatSummary, bucketMin: number): string {
  const gap = s.longestGapMin >= bucketMin * 3 ? ` El hueco más largo sin sync es de ${s.longestGapMin} min.` : "";
  const refused = s.rejected === 0 ? "ningún sync rechazado" : s.rejected === 1 ? "1 sync rechazado" : `${s.rejected} syncs rechazados`;
  return `Latido de las últimas 24 horas: ${s.beaten} de ${s.total} franjas de ${bucketMin} minutos con sync, ${refused}.${gap}`;
}

// ---------------------------------------------------------------------------
// Web vitals
// ---------------------------------------------------------------------------

export const VITAL_NAMES = ["LCP", "INP", "CLS", "TTFB", "FCP"] as const;
export type VitalName = (typeof VITAL_NAMES)[number];

/** web.dev thresholds: good up to the first value, poor above the second. ms, CLS unitless. */
export const VITAL_THRESHOLDS: Record<VitalName, [number, number]> = {
  LCP: [2500, 4000],
  INP: [200, 500],
  CLS: [0.1, 0.25],
  TTFB: [800, 1800],
  FCP: [1800, 3000],
};

/** Light's own budget, tighter than «good». */
export const VITAL_BUDGET: Partial<Record<VitalName, number>> = { LCP: 1200, INP: 100 };

export type VitalRating = "good" | "needs-improvement" | "poor";

export function rateVital(metric: VitalName, p75: number | null): VitalRating | null {
  if (p75 == null || !Number.isFinite(p75)) return null;
  const [good, poor] = VITAL_THRESHOLDS[metric];
  return p75 <= good ? "good" : p75 <= poor ? "needs-improvement" : "poor";
}

const dec = (n: number, digits: number) =>
  new Intl.NumberFormat("es", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);

/** «0,7 s», «48 ms», «0,04». */
export function formatVital(metric: VitalName, v: number): string {
  if (metric === "CLS") return dec(v, 2);
  if (v >= 1000) return `${dec(v / 1000, 1)} s`;
  return `${Math.round(v)} ms`;
}

const VITAL_ROUTE_SET = new Set(["/", "/ideas", "/salud", "/login", "/consent"]);

/**
 * The pattern a path reports its vitals under, or null when `/api/vitals` doesn't take it. A slug never leaves the
 * browser: `/p/filmia` becomes `/p/[slug]`.
 */
export function vitalRouteOf(pathname: string | null | undefined): string | null {
  if (!pathname) return null;
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (VITAL_ROUTE_SET.has(path)) return path;
  if (/^\/p\/[^/]+$/.test(path)) return "/p/[slug]";
  return null;
}

// ---------------------------------------------------------------------------
// Free tiers
// ---------------------------------------------------------------------------

export function usedPct(h: { used: number; limit: number }): number {
  return h.limit > 0 ? (h.used / h.limit) * 100 : 0;
}

/** Closest to its limit first; ties keep their order. */
export function byTightest<T extends { used: number; limit: number }>(rows: T[]): T[] {
  return rows
    .map((r, i) => ({ r, i, p: usedPct(r) }))
    .sort((a, b) => b.p - a.p || a.i - b.i)
    .map((x) => x.r);
}

/** «<1 %», «3 %», «180 %». */
export function pctLabel(pct: number): string {
  if (pct > 0 && pct < 1) return "<1 %";
  return `${nf.format(Math.round(pct))} %`;
}

export function formatAmount(n: number, unit: string): string {
  if (unit === "bytes") {
    return n >= 1024 ** 3 ? `${dec(n / 1024 ** 3, 2)} GB` : `${dec(n / 1024 ** 2, 1)} MB`;
  }
  return `${nf.format(n)} ${unit}`;
}
