/**
 * The usage half of the owner's Salud page (`/salud`): how much of Light's own limits and of the free tiers this
 * deploy uses. Read-only; the queries take any `Db` so tests run them on PGlite.
 */
import { getTableName, is, sql } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { runBatch, type Db } from "@/db";
import * as schema from "@/db/schema";
import { rateLimit, syncState } from "@/db/schema";
import { SYNCS_DAY_KEY } from "./apply-snapshot";
import { IDEAS_DAY_MS, IDEAS_PER_DAY } from "./ideas";
import { IDEAS_DAILY_KEY } from "./ideas-db";
import { MCP_RATE_LIMIT, SYNC_RATE_LIMIT, type RateLimitRule } from "./rate-limit";

/**
 * Free-tier figures, from the vendors' docs on the date below (Vercel Hobby:
 * vercel.com/docs/plans/hobby; Neon Free: neon.com/docs/introduction/plans). Check again
 * before relying on them: both vendors change these.
 */
export const FREE_TIERS = {
  checkedOn: "2026-12-14",
  vercel: {
    functionInvocationsPerMonth: 1_000_000,
    activeCpuHoursPerMonth: 4,
    fastDataTransferGbPerMonth: 100,
    /** Hobby can't buy more: past a limit the feature stops until 30 days have passed. */
  },
  neon: {
    storageBytesPerProject: 1024 ** 3,
    computeCuHoursPerMonth: 100,
    egressGbPerMonth: 5,
    /** Compute suspends after this long without queries (can't be turned off on Free). */
    suspendAfterMin: 5,
    /** Smallest compute size; an awake compute uses at least this many CU. */
    minCu: 0.25,
  },
} as const;

const DAYS_PER_MONTH = 30;

/** Every table in the schema, for the row counts. */
const TABLES: string[] = Object.values(schema)
  .filter((v) => is(v, PgTable))
  .map((t) => getTableName(t as PgTable))
  .sort();

export type DoorHits = { door: "sync" | "mcp" | "ideas"; rejected: number };

export type Usage = {
  syncCount: number;
  lastSyncAt: Date | null;
  lastOk: boolean;
  /** Accepted snapshots in the current 24 h window (`stat:syncs`). */
  syncsLastDay: number;
  ideasUsed: number;
  ideasLimit: number;
  /** When the ideas window ends (null when no window is open). */
  ideasResetAt: Date | null;
  /** Requests refused in each door's current window. */
  hits: DoorHits[];
  rows: { table: string; count: number }[];
  dbBytes: number;
};

/** Requests over the limit in windows that are still open, for keys starting with `prefix`. */
function overLimit(prefix: string, rule: RateLimitRule, now: number) {
  return sql<number>`coalesce(sum(greatest(${rateLimit.count} - ${rule.limit}, 0)) filter (where ${rateLimit.key} like ${prefix + "%"} and ${rateLimit.lastRequest} > ${now - rule.windowMs}), 0)::int`;
}

function windowCount(key: string, windowMs: number, now: number) {
  return sql<number>`coalesce(max(${rateLimit.count}) filter (where ${rateLimit.key} = ${key} and ${rateLimit.lastRequest} > ${now - windowMs}), 0)::int`;
}

function windowStart(key: string, windowMs: number, now: number) {
  return sql<number | null>`max(${rateLimit.lastRequest}) filter (where ${rateLimit.key} = ${key} and ${rateLimit.lastRequest} > ${now - windowMs})`;
}

const IDEAS_RULE = { limit: IDEAS_PER_DAY, windowMs: IDEAS_DAY_MS };

export async function getUsage(db: Db, now = new Date()): Promise<Usage> {
  const t = now.getTime();
  // Table names come from the schema, never from input. Uncorrelated subqueries, so they can
  // sit next to the aggregates over `rate_limit` in one select.
  const tableCounts = Object.fromEntries(
    TABLES.map((name, i) => [`c${i}`, sql<number>`(select count(*)::int from ${sql.identifier(name)})`]),
  );

  const [stateRows, limits] = await runBatch(db, (d) => [
    d.select({ syncCount: syncState.syncCount, lastSyncAt: syncState.lastSyncAt, lastOk: syncState.lastOk }).from(syncState),
    d
      .select({
        syncsLastDay: windowCount(SYNCS_DAY_KEY, 86_400_000, t),
        ideasUsed: windowCount(IDEAS_DAILY_KEY, IDEAS_DAY_MS, t),
        ideasWindowStart: windowStart(IDEAS_DAILY_KEY, IDEAS_DAY_MS, t),
        sync: overLimit("sync:", SYNC_RATE_LIMIT, t),
        mcp: overLimit("mcp:", MCP_RATE_LIMIT, t),
        ideas: overLimit(IDEAS_DAILY_KEY, IDEAS_RULE, t),
        bytes: sql<number>`pg_database_size(current_database())::float8`,
        ...tableCounts,
      })
      .from(rateLimit),
  ]);

  const state = stateRows[0];
  const l = limits[0];
  const c = l as unknown as Record<string, number>;
  const ideasStart = l.ideasWindowStart == null ? null : Number(l.ideasWindowStart);

  return {
    syncCount: state?.syncCount ?? 0,
    lastSyncAt: state?.lastSyncAt ?? null,
    lastOk: state?.lastOk ?? false,
    syncsLastDay: l.syncsLastDay,
    ideasUsed: Math.min(l.ideasUsed, IDEAS_PER_DAY),
    ideasLimit: IDEAS_PER_DAY,
    ideasResetAt: ideasStart == null ? null : new Date(ideasStart + IDEAS_DAY_MS),
    hits: [
      { door: "sync", rejected: l.sync },
      { door: "mcp", rejected: l.mcp },
      { door: "ideas", rejected: l.ideas },
    ],
    rows: TABLES.map((table, i) => ({ table, count: Number(c[`c${i}`]) })),
    dbBytes: Number(l.bytes),
  };
}

export type Headroom = { label: string; used: number; limit: number; unit: string; note: string };

/**
 * Rough monthly projection from the last day. It only sees what Light records: `/api/sync`
 * calls and the database. Screen visits and MCP calls also count as Vercel invocations.
 */
export function estimateHeadroom(u: Pick<Usage, "syncsLastDay" | "dbBytes">): Headroom[] {
  const { vercel, neon } = FREE_TIERS;
  const syncsPerMonth = u.syncsLastDay * DAYS_PER_MONTH;
  // Each sync keeps Neon awake for `suspendAfterMin`; at most 24 h a day.
  const awakeHoursPerDay = Math.min(24, (u.syncsLastDay * neon.suspendAfterMin) / 60);
  const cuHours = awakeHoursPerDay * DAYS_PER_MONTH * neon.minCu;
  return [
    {
      label: "Vercel · invocaciones de funciones",
      used: syncsPerMonth,
      limit: vercel.functionInvocationsPerMonth,
      unit: "al mes",
      note: "Solo /api/sync, a este ritmo. La pantalla y el MCP suman aparte.",
    },
    {
      label: "Neon · almacenamiento",
      used: u.dbBytes,
      limit: neon.storageBytesPerProject,
      unit: "bytes",
      note: "Tamaño actual de la base. Al pasarse, Neon rechaza escrituras.",
    },
    {
      label: "Neon · cómputo",
      used: Math.round(cuHours * 10) / 10,
      limit: neon.computeCuHoursPerMonth,
      unit: "CU-h al mes",
      note: `Cota alta: cada sync mantiene Neon despierto ${neon.suspendAfterMin} min a ${neon.minCu} CU. Al pasarse, Neon suspende el cómputo hasta el mes siguiente.`,
    },
  ];
}
