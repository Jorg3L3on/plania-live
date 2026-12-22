import { and, eq, inArray, lt, notInArray, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { LightSnapshot } from "@/contract/light-contract";
import { SCHEMA_VERSION } from "@/contract/light-contract";
import { runBatch, type Db } from "@/db";
import { activity, answers, cardPhoto, ideas, projects, syncBeat, syncState } from "@/db/schema";
import { nextBeatAt } from "@/lib/freshness";

import { ANSWER_KEEP_MS, ANSWER_STATUS_FOR, ANSWER_UPDATE_FROM, pendingAnswerOf } from "./answers";
import { auditInsert, auditPrune } from "./audit";
import { STATUS_FOR_UPDATE, UPDATE_ALLOWED_FROM } from "./ideas";
import { firstNewWaiting, NOTIFY_APPLIED_AFTER_MS, totalWaiting, type WaitingPush } from "./push";
import { pruneRateLimits, rateLimitUpsert } from "./rate-limit";
import type { ApplyOutcome, StoredSyncState, SyncRejection } from "./sync-route";

/** The feed keeps at most this many rows (the contract caps a snapshot at the same number). */
export const ACTIVITY_MAX = 300;

/** The heartbeat strip on Salud: 5-minute buckets, kept for 48 h. */
export const BEAT_BUCKET_MS = 5 * 60_000;
export const BEAT_KEEP_MS = 48 * 3_600_000;

export function beatBucket(now: Date): Date {
  return new Date(Math.floor(now.getTime() / BEAT_BUCKET_MS) * BEAT_BUCKET_MS);
}

/** Bumps one counter of the current bucket (as a query, for batches). */
function beatUpsert(db: Db, column: "syncs" | "rejected", now: Date) {
  const bucket = beatBucket(now);
  return db
    .insert(syncBeat)
    .values({ bucket, syncs: column === "syncs" ? 1 : 0, rejected: column === "rejected" ? 1 : 0 })
    .onConflictDoUpdate({
      target: syncBeat.bucket,
      set: column === "syncs" ? { syncs: sql`${syncBeat.syncs} + 1` } : { rejected: sql`${syncBeat.rejected} + 1` },
    });
}

function beatPrune(db: Db, now: Date) {
  return db.delete(syncBeat).where(lt(syncBeat.bucket, new Date(now.getTime() - BEAT_KEEP_MS)));
}

export async function getLastAcceptedMs(db: Db): Promise<number | null> {
  const [row] = await db.select({ ts: syncState.lastRequestTs }).from(syncState).where(eq(syncState.id, 1));
  return row?.ts ? Number(row.ts) : null;
}

const STORED_STATE = {
  lastOk: syncState.lastOk,
  schemaVersion: syncState.schemaVersion,
  counts: syncState.counts,
  waiting: syncState.waiting,
};

/** `last_request_ts` is text holding 13 digits; compared as a number. */
const olderThan = (tsMs: number) =>
  sql`(${syncState.lastRequestTs} is null or ${syncState.lastRequestTs}::bigint < ${String(tsMs)}::bigint)`;

/**
 * The replay guard as one conditional write: the request claims its signed timestamp, and the claim only lands
 * when the stored one is older. Two concurrent requests with the same timestamp can't both win: Postgres serializes
 * the upsert on the row, and the second sees the first's timestamp. Returns the stored state (the claim changes
 * nothing else), or null when the claim failed (a replay).
 */
export async function claimRequestTs(db: Db, tsMs: number): Promise<StoredSyncState | null> {
  const rows = await db
    .insert(syncState)
    .values({ id: 1, lastRequestTs: String(tsMs) })
    .onConflictDoUpdate({ target: syncState.id, set: { lastRequestTs: String(tsMs) }, setWhere: olderThan(tsMs) })
    .returning(STORED_STATE);
  return rows[0] ?? null;
}

/**
 * A correctly signed request with another contract version: keep the old snapshot, but note the version so the
 * screen can ask for an update. The request time was already claimed. `last_sync_at` stays at the last snapshot
 * that was actually stored.
 */
export async function recordSchemaMismatch(db: Db, version: unknown): Promise<void> {
  const state = {
    lastOk: false,
    // -1 when Plania sent something that isn't a version number at all.
    schemaVersion: typeof version === "number" && Number.isInteger(version) && Math.abs(version) < 2 ** 31 ? version : -1,
  };
  await db.insert(syncState).values({ id: 1, ...state }).onConflictDoUpdate({ target: syncState.id, set: state });
}

/**
 * A refused request: one audit row (reason code or field paths, never values) and the bucket's `rejected` count.
 * Never throws.
 */
export async function recordSyncRejected(db: Db, kind: SyncRejection, detail: string, now = new Date()): Promise<void> {
  try {
    await runBatch(db, (d) => [beatUpsert(d, "rejected", now), auditInsert(d, kind, detail, now), auditPrune(d)]);
  } catch {
    // Dropped on purpose: the audit must not break the door it watches.
  }
}

/** Accepted snapshots in the last day (fixed 24 h window), for the usage page. */
export const SYNCS_DAY_KEY = "stat:syncs";
const DAY = { limit: Number.MAX_SAFE_INTEGER, windowMs: 86_400_000 };

/** A heartbeat over the same good shape only touches `sync_state`. */
export function canTakeFastPath(snap: LightSnapshot, prev: StoredSyncState | null): boolean {
  return (
    snap.heartbeat &&
    !!prev &&
    prev.lastOk &&
    prev.schemaVersion === snap.schema_version &&
    prev.counts?.projects === snap.projects.length
  );
}

async function readStoredState(db: Db): Promise<StoredSyncState | null> {
  const [row] = await db.select(STORED_STATE).from(syncState).where(eq(syncState.id, 1));
  return row ?? null;
}

/**
 * Stores a validated snapshot. Everything that comes from the Mac replaces what was there; only the ideas inbox
 * and the owner's answers are Light's own. Runs as one unit (`runBatch`: a single Neon HTTP batch, i.e. one transaction). Storage stays
 * bounded: projects and activity are replaced (the contract allows at most 300 activity rows), and expired
 * `rate_limit` and `sync_beat` rows are pruned here.
 *
 * Heartbeat fast path: when `snap.heartbeat` is true and the stored state is a good one for the same shape (last
 * sync ok, same schema version, same number of projects), only `sync_state`'s time, version and count move, plus
 * the idea and answer updates and the counters; projects, activity, totals, headline and `waiting` stay as they are.
 *
 * `prev` is the stored state as the replay claim returned it; when omitted (tests) it is read first.
 */
export async function applySnapshot(
  db: Db,
  snap: LightSnapshot,
  requestTsMs: number,
  now = new Date(),
  prev?: StoredSyncState | null,
): Promise<ApplyOutcome> {
  const before = prev === undefined ? await readStoredState(db) : prev;
  const fast = canTakeFastPath(snap, before);
  const waiting = totalWaiting(snap.projects);
  const prevWaiting = before?.waiting ?? 0;
  // Only then does the batch read the old Te toca, to name what is new.
  const rose = !fast && waiting > prevWaiting;
  const slugs = snap.projects.map((p) => p.slug);

  // Never moves the replay guard backwards (the claim already wrote this request's time).
  const requestTs = sql`case when ${olderThan(requestTsMs)} then ${String(requestTsMs)} else ${syncState.lastRequestTs} end`;
  const common = {
    lastSyncAt: now,
    lastOk: true,
    planiaVersion: snap.plania_version,
    schemaVersion: snap.schema_version,
    nextBeatBy: nextBeatAt(snap, now),
  };
  const full = {
    ...common,
    totals: snap.totals,
    headline: snap.headline,
    counts: { projects: snap.projects.length, activity: snap.activity.length },
    waiting,
  };

  const photoIds = [...new Set(snap.projects.flatMap((p) => p.data.te_toca.items).flatMap((i) => i.card?.photos.map((f) => f.id) ?? []))];

  const oldTeTocaQuery = (d: Db) =>
    d.select({ slug: projects.slug, teToca: sql<LightSnapshot["projects"][number]["data"]["te_toca"] | null>`${projects.data}->'te_toca'` }).from(projects);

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

  const pendingAnswersQuery = (d: Db) =>
    d
      .update(answers)
      .set({ handedAt: sql`coalesce(${answers.handedAt}, ${now.toISOString()}::timestamptz)` })
      .where(eq(answers.status, "pending"))
      .returning();
  const heldPhotosQuery = (d: Db) =>
    d
      .select({ id: cardPhoto.id })
      .from(cardPhoto)
      .where(photoIds.length ? inArray(cardPhoto.id, photoIds) : sql`false`);

  const answerUpdate = (d: Db, u: LightSnapshot["answer_updates"][number]) =>
    d
      .update(answers)
      .set({ status: ANSWER_STATUS_FOR[u.status], reason: u.status === "refused" ? u.reason : null, updatedAt: now })
      .where(and(eq(answers.id, u.id), inArray(answers.status, ANSWER_UPDATE_FROM[u.status])))
      .returning({ status: answers.status, title: answers.title, slug: answers.projectSlug, createdAt: answers.createdAt });

  const results = await runBatch(db, (d) => {
    const queries: [BatchItem<"pg">, ...BatchItem<"pg">[]] = [
      // First, so it sees the projects as they were (empty when nothing rose).
      rose ? oldTeTocaQuery(d) : d.select({ slug: projects.slug }).from(projects).where(sql`false`),
    ];

    if (!fast) {
      queries.push(
        slugs.length ? d.delete(projects).where(notInArray(projects.slug, slugs)) : d.delete(projects),
        d.delete(activity),
        // A photo lives only as long as a card shows it.
        photoIds.length ? d.delete(cardPhoto).where(notInArray(cardPhoto.id, photoIds)) : d.delete(cardPhoto),
      );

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

    const set = fast ? common : full;
    queries.push(
      d
        .insert(syncState)
        .values({ id: 1, ...full, lastRequestTs: String(requestTsMs), syncCount: 1 })
        .onConflictDoUpdate({
          target: syncState.id,
          set: { ...set, lastRequestTs: requestTs, syncCount: sql`${syncState.syncCount} + 1` },
        }),
      rateLimitUpsert(d, SYNCS_DAY_KEY, DAY, now.getTime()),
      pruneRateLimits(d, now.getTime()),
      beatUpsert(d, "syncs", now),
      beatPrune(d, now),
    );

    queries.push(d.delete(answers).where(and(inArray(answers.status, ["applied", "refused"]), lt(answers.updatedAt, new Date(now.getTime() - ANSWER_KEEP_MS)))));
    // Last, in this order: the answer updates, then what is still pending, so what was acknowledged in this same
    // request is not handed back again.
    for (const u of snap.answer_updates) queries.push(answerUpdate(d, u));
    queries.push(heldPhotosQuery(d), pendingAnswersQuery(d), pendingQuery(d));
    return queries;
  });
  const pending = results[results.length - 1] as Awaited<ReturnType<typeof pendingQuery>>;
  const pendingAnswers = results[results.length - 2] as Awaited<ReturnType<typeof pendingAnswersQuery>>;
  pendingAnswers.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const held = new Set((results[results.length - 3] as Awaited<ReturnType<typeof heldPhotosQuery>>).map((r) => r.id));
  const told = results.slice(results.length - 3 - snap.answer_updates.length, results.length - 3).flatMap((r) => r as Awaited<ReturnType<typeof answerUpdate>>);

  let push: WaitingPush | null = null;
  if (rose) {
    const old = results[0] as Awaited<ReturnType<typeof oldTeTocaQuery>>;
    const map = new Map(
      old.map((r) => [r.slug, { count: r.teToca?.count ?? 0, items: r.teToca?.items ?? [] }]),
    );
    push = { count: waiting, item: firstNewWaiting(snap.projects, map) };
  } else {
    // What Plania did with an answer: always when it was not applied; when it was, only if the owner has likely left.
    const news = told.find((t) => t.status === "refused") ?? told.find((t) => t.status === "applied" && now.getTime() - t.createdAt.getTime() > NOTIFY_APPLIED_AFTER_MS);
    if (news) push = { count: waiting, item: null, answer: { projectSlug: news.slug, title: news.title, applied: news.status === "applied" } };
  }

  return {
    response: { ok: true, schema_version: SCHEMA_VERSION, pending_ideas: pending, pending_answers: pendingAnswers.flatMap(pendingAnswerOf), wanted_photos: photoIds.filter((id) => !held.has(id)) },
    fastPath: fast,
    push,
  };
}
