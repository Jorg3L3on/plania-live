import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { LightSnapshot, SyncResponse } from "@/contract/light-contract";
import { SCHEMA_VERSION } from "@/contract/light-contract";
import type { Db } from "@/db";
import { activity, ideas, projects, syncState } from "@/db/schema";

const STATUS_FOR_UPDATE = { received: "delivered", accepted: "accepted", discarded: "discarded" } as const;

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

/**
 * Stores a validated snapshot. Everything that comes from the Mac replaces what was there;
 * only the ideas inbox is Light's own. Runs as one Neon HTTP batch (a single transaction).
 */
export async function applySnapshot(
  db: Db,
  snap: LightSnapshot,
  requestTsMs: number,
): Promise<SyncResponse> {
  const now = new Date();
  const slugs = snap.projects.map((p) => p.slug);

  const queries: [BatchItem<"pg">, ...BatchItem<"pg">[]] = [
    slugs.length
      ? db.delete(projects).where(notInArray(projects.slug, slugs))
      : db.delete(projects),
    db.delete(activity),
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
    queries.push(db.insert(projects).values(row).onConflictDoUpdate({ target: projects.slug, set: row }));
  }

  if (snap.activity.length) {
    queries.push(
      db.insert(activity).values(
        snap.activity.map((a) => ({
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
      db
        .update(ideas)
        .set({
          status: STATUS_FOR_UPDATE[u.status],
          planiaKey: u.status === "accepted" ? u.plania_key : null,
          updatedAt: now,
        })
        // Never move an idea backwards (e.g. a late `received` after `accepted`).
        .where(
          and(
            eq(ideas.id, u.id),
            inArray(ideas.status, u.status === "received" ? ["pending"] : ["pending", "delivered"]),
          ),
        ),
    );
  }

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
  queries.push(
    db.insert(syncState).values({ id: 1, ...state }).onConflictDoUpdate({ target: syncState.id, set: state }),
  );

  // Last, so ideas acknowledged in this same request are not handed back again.
  const pendingQuery = db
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

  queries.push(pendingQuery);
  const results = await db.batch(queries);
  const pending = results[results.length - 1] as Awaited<typeof pendingQuery>;

  return { ok: true, schema_version: SCHEMA_VERSION, pending_ideas: pending };
}
