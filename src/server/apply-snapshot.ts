import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { LightSnapshot, SyncResponse } from "@/contract/light-contract";
import { SCHEMA_VERSION } from "@/contract/light-contract";
import { runBatch, type Db } from "@/db";
import { activity, ideas, projects, syncState } from "@/db/schema";

import { STATUS_FOR_UPDATE, UPDATE_ALLOWED_FROM } from "./ideas";
import { pruneRateLimits, rateLimitUpsert } from "./rate-limit";

/** The feed keeps at most this many rows (the contract caps a snapshot at the same number). */
export const ACTIVITY_MAX = 300;

export async function getLastAcceptedMs(db: Db): Promise<number | null> {
  const [row] = await db.select({ ts: syncState.lastRequestTs }).from(syncState).where(eq(syncState.id, 1));
  return row?.ts ? Number(row.ts) : null;
}

/**
 * A correctly signed request with another contract version: keep the old snapshot, but note
 * the version (and the request time, for the replay guard) so the screen can ask for an update.
 * `last_sync_at` stays at the last snapshot that was actually stored.
 */
export async function recordSchemaMismatch(db: Db, version: unknown, requestTsMs: number): Promise<void> {
  const state = {
    lastOk: false,
    lastRequestTs: String(requestTsMs),
    // -1 when Plania sent something that isn't a version number at all.
    schemaVersion: typeof version === "number" && Number.isInteger(version) && Math.abs(version) < 2 ** 31 ? version : -1,
  };
  await db.insert(syncState).values({ id: 1, ...state }).onConflictDoUpdate({ target: syncState.id, set: state });
}

/** Accepted snapshots in the last day (fixed 24 h window), for the usage page. */
export const SYNCS_DAY_KEY = "stat:syncs";
const DAY = { limit: Number.MAX_SAFE_INTEGER, windowMs: 86_400_000 };

/**
 * Stores a validated snapshot. Everything that comes from the Mac replaces what was there;
 * only the ideas inbox is Light's own. Runs as one unit (`runBatch`: a single Neon HTTP batch,
 * i.e. one transaction). Storage stays bounded: projects and activity are replaced (the
 * contract allows at most 300 activity rows), and expired `rate_limit` rows are pruned here.
 */
export async function applySnapshot(
  db: Db,
  snap: LightSnapshot,
  requestTsMs: number,
  now = new Date(),
): Promise<SyncResponse> {
  const slugs = snap.projects.map((p) => p.slug);
  const state = {
    lastSyncAt: now,
    lastRequestTs: String(requestTsMs),
    lastOk: true,
    planiaVersion: snap.plania_version,
    schemaVersion: snap.schema_version,
    totals: snap.totals,
    headline: snap.headline,
    counts: { projects: snap.projects.length, activity: snap.activity.length },
  };

  const pendingQuery = (d: Db) =>
    d
      .select({
        id: ideas.id,
        project_slug: ideas.projectSlug,
        text: ideas.text,
        source: ideas.source,
        created_at: sql<string>`to_char(${ideas.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
      })
      .from(ideas)
      .where(eq(ideas.status, "pending"))
      .orderBy(ideas.createdAt);

  const results = await runBatch(db, (d) => {
    const queries: [BatchItem<"pg">, ...BatchItem<"pg">[]] = [
      slugs.length ? d.delete(projects).where(notInArray(projects.slug, slugs)) : d.delete(projects),
      d.delete(activity),
    ];

    for (const p of snap.projects) {
      const row = {
        slug: p.slug,
        title: p.title,
        headline: p.headline,
        paused: p.paused,
        changedAt: new Date(p.changed_at),
        data: p.data,
        snapshotAt: now,
      };
      queries.push(d.insert(projects).values(row).onConflictDoUpdate({ target: projects.slug, set: row }));
    }

    if (snap.activity.length) {
      queries.push(
        d.insert(activity).values(
          snap.activity.slice(0, ACTIVITY_MAX).map((a) => ({
            projectSlug: a.project_slug,
            at: new Date(a.at),
            kind: a.kind,
            line: a.line,
          })),
        ),
      );
    }

    for (const u of snap.idea_updates) {
      queries.push(
        d
          .update(ideas)
          .set({
            status: STATUS_FOR_UPDATE[u.status],
            planiaKey: u.status === "accepted" ? u.plania_key : null,
            updatedAt: now,
          })
          // Never move an idea backwards (e.g. a late `received` after `accepted`).
          .where(and(eq(ideas.id, u.id), inArray(ideas.status, UPDATE_ALLOWED_FROM[u.status]))),
      );
    }

    queries.push(
      d
        .insert(syncState)
        .values({ id: 1, ...state, syncCount: 1 })
        .onConflictDoUpdate({ target: syncState.id, set: { ...state, syncCount: sql`${syncState.syncCount} + 1` } }),
      rateLimitUpsert(d, SYNCS_DAY_KEY, DAY, now.getTime()),
      pruneRateLimits(d, now.getTime()),
    );

    // Last, so ideas acknowledged in this same request are not handed back again.
    queries.push(pendingQuery(d));
    return queries;
  });
  const pending = results[results.length - 1] as Awaited<ReturnType<typeof pendingQuery>>;

  return { ok: true, schema_version: SCHEMA_VERSION, pending_ideas: pending };
}
