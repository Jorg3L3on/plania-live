/**
 * Data for the Salud page: the sync heartbeat strip (`sync_beat`) and first-party web vitals (`web_vitals`), plus
 * the `/api/vitals` handler that fills the latter. Queries take any `Db`, so tests run them on PGlite.
 */
import { asc, gte, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { runBatch, type Db } from "@/db";
import { syncBeat, webVitals } from "@/db/schema";
import { guardOwner, jsonError, readJson, type OwnerDoorDeps } from "./owner-door";
import type { RateLimitResult } from "./rate-limit";

export type Beat = { bucket: Date; syncs: number; rejected: number };

const DAY_MS = 86_400_000;

/** Buckets of the last 24 h that exist, oldest first. */
export async function getBeats(db: Db, now: Date = new Date()): Promise<Beat[]> {
  return db
    .select({ bucket: syncBeat.bucket, syncs: syncBeat.syncs, rejected: syncBeat.rejected })
    .from(syncBeat)
    .where(gte(syncBeat.bucket, new Date(now.getTime() - DAY_MS)))
    .orderBy(asc(syncBeat.bucket));
}

export const VITAL_METRICS = ["LCP", "INP", "CLS", "TTFB", "FCP"] as const;
export type VitalMetric = (typeof VITAL_METRICS)[number];
export type VitalSummary = { metric: VitalMetric; p75: number | null; samples: number };

/** Route patterns, never URLs: a slug or a query never reaches the table. */
export const VITAL_ROUTES = ["/", "/p/[slug]", "/ideas", "/salud", "/login", "/consent"] as const;

export const VITALS_MAX = 500;

/** 75th percentile per metric over the stored ring (`percentile_cont` in SQL). Always one entry per metric. */
export async function getVitals(db: Db): Promise<VitalSummary[]> {
  const rows = await db
    .select({
      metric: webVitals.metric,
      p75: sql<number | null>`percentile_cont(0.75) within group (order by ${webVitals.value})`,
      samples: sql<number>`count(*)::int`,
    })
    .from(webVitals)
    .groupBy(webVitals.metric);
  const byMetric = new Map(rows.map((r) => [r.metric, r]));
  return VITAL_METRICS.map((metric) => {
    const r = byMetric.get(metric);
    return { metric, p75: r?.p75 == null ? null : Number(r.p75), samples: r ? Number(r.samples) : 0 };
  });
}

/** Inserts one sample and keeps the ring at `VITALS_MAX` rows. */
export async function insertVital(db: Db, v: { metric: VitalMetric; value: number; route: string }, now = new Date()) {
  await runBatch(db, (d) => [
    d.insert(webVitals).values({ ...v, at: now }),
    d
      .delete(webVitals)
      .where(lt(webVitals.id, sql`(select coalesce(max(${webVitals.id}), 0) - ${VITALS_MAX} + 1 from ${webVitals})`)),
  ]);
}

// ---------------------------------------------------------------------------
// /api/vitals
// ---------------------------------------------------------------------------

export const vitalSchema = z
  .object({
    metric: z.enum(VITAL_METRICS),
    value: z.number().finite().min(0).max(600_000),
    route: z.enum(VITAL_ROUTES),
  })
  .strict();

export type VitalsRouteDeps = OwnerDoorDeps & {
  rateLimit: () => Promise<RateLimitResult>;
  insert: (v: z.infer<typeof vitalSchema>) => Promise<void>;
};

/** `POST` one sample: owner session, same origin, 60/min, strict body. Answers 204. */
export function createVitalsRoute(deps: VitalsRouteDeps) {
  return async function POST(request: Request): Promise<Response> {
    const denied = await guardOwner(request, deps, { sameOrigin: true });
    if (denied) return denied;
    const limited = await deps.rateLimit();
    if (!limited.ok) {
      return Response.json(
        { ok: false, error: "rate_limited" },
        { status: 429, headers: { "cache-control": "no-store", "retry-after": String(limited.retryAfterS) } },
      );
    }
    const body = await readJson(request, vitalSchema, 1024);
    if (!body.ok) return body.response;
    try {
      await deps.insert(body.data);
    } catch {
      return jsonError(503, "storage_unavailable");
    }
    return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  };
}
