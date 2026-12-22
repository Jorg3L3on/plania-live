import "server-only";
import { and, asc, desc, eq, gte, lte, sql, type SQL } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { getDb, runBatch } from "@/db";
import { activity, answers, ideas, passkey, projects, rateLimit, syncState } from "@/db/schema";
import type { AnswerView } from "@/lib/answers";
import { sortByAttention } from "@/lib/insight";
import { answerView, listAnswers } from "./answers";
import { ANSWERS_TAG, IDEAS_TAG, SNAPSHOT_TAG } from "./cache-tags";
import { IDEAS_DAY_MS, IDEAS_PER_DAY } from "./ideas";
import { IDEAS_DAILY_KEY } from "./ideas-db";
import type { IdeaRow } from "./ideas";
import { dbIdeaStore } from "./ideas-db";
import type { ActivityQuery } from "./mcp/tools";

export type SyncStateRow = typeof syncState.$inferSelect;
export type ProjectRow = typeof projects.$inferSelect;
export type ActivityRow = typeof activity.$inferSelect;

export async function getSyncState(): Promise<SyncStateRow | null> {
  const [row] = await getDb().select().from(syncState).where(eq(syncState.id, 1));
  return row ?? null;
}

/** Read-only: the home screen never writes. */
export async function getHomeData(): Promise<{ state: SyncStateRow | null; projects: ProjectRow[] }> {
  const db = getDb();
  const [stateRows, projectRows] = await runBatch(db, (d) => [
    d.select().from(syncState).where(eq(syncState.id, 1)),
    d.select().from(projects).orderBy(asc(projects.paused), desc(projects.changedAt)),
  ]);
  return { state: stateRows[0] ?? null, projects: projectRows };
}

export async function getProjectPage(slug: string): Promise<{ state: SyncStateRow | null; project: ProjectRow | null }> {
  const db = getDb();
  const [stateRows, projectRows] = await runBatch(db, (d) => [
    d.select().from(syncState).where(eq(syncState.id, 1)),
    d.select().from(projects).where(eq(projects.slug, slug)).limit(1),
  ]);
  return { state: stateRows[0] ?? null, project: projectRows[0] ?? null };
}

/** Newest first. Read-only, like the rest of this file. */
export async function getRecentActivity(q: ActivityQuery): Promise<{ state: SyncStateRow | null; rows: ActivityRow[] }> {
  const db = getDb();
  const where: SQL[] = [];
  if (q.project) where.push(eq(activity.projectSlug, q.project));
  if (q.since) where.push(gte(activity.at, q.since));
  if (q.until) where.push(lte(activity.at, q.until));
  const [stateRows, rows] = await runBatch(db, (d) => [
    d.select().from(syncState).where(eq(syncState.id, 1)),
    d
      .select()
      .from(activity)
      .where(where.length ? and(...where) : undefined)
      .orderBy(desc(activity.at), desc(activity.id))
      .limit(q.limit),
  ]);
  return { state: stateRows[0] ?? null, rows };
}

/** «Mis ideas»: newest first, optionally for one project. */
export async function getIdeas(project?: string, limit = 50): Promise<IdeaRow[]> {
  return dbIdeaStore(getDb()).list({ project, limit });
}

// ---------------------------------------------------------------------------
// The screen's reads, cached. Plania writes through /api/sync, which expires SNAPSHOT_TAG; the ideas actions and
// add_idea expire IDEAS_TAG. Between those writes a page or a pulse costs no query, so Neon can sleep.
// `use cache: remote` keeps the entries in the host's shared cache (on Vercel, its runtime cache); with the default
// in-memory handler a serverless instance would rarely see its own entries again. Locally it is plain memory.
// The lifetime is a safety net in case a tag expiry is lost: while Plania works a heartbeat arrives every 30 s and
// expires the tag anyway; while it is idle (up to 60 min between beats) nothing changes for the cache to miss.
// The MCP door keeps using the uncached functions above (its queries carry free date ranges).
// ---------------------------------------------------------------------------

/** The time of this request, for what a page dates against now. Call it only after the session was read. */
export const requestTime = (): number => Date.now();

const SNAPSHOT_LIFE = { stale: 0, revalidate: 300, expire: 3600 } as const;

/** Sync state and every project, the ones that need the owner first. */
export async function readHome(): Promise<{ state: SyncStateRow | null; projects: ProjectRow[] }> {
  "use cache: remote";
  cacheTag(SNAPSHOT_TAG);
  cacheLife(SNAPSHOT_LIFE);
  const { state, projects: rows } = await getHomeData();
  return { state, projects: sortByAttention(rows) };
}

/** The newest feed lines, for all projects or one. */
export async function readFeed(project: string | null, limit: number): Promise<ActivityRow[]> {
  "use cache: remote";
  cacheTag(SNAPSHOT_TAG);
  cacheLife(SNAPSHOT_LIFE);
  return (await getRecentActivity({ project: project ?? undefined, limit })).rows;
}

/** «Mis ideas», for all projects or one. */
export async function readIdeas(project: string | null, limit = 50): Promise<IdeaRow[]> {
  "use cache: remote";
  cacheTag(IDEAS_TAG);
  cacheLife(SNAPSHOT_LIFE);
  return getIdeas(project ?? undefined, limit);
}

/** The owner's answers and comments, newest first. */
export async function readAnswers(): Promise<AnswerView[]> {
  "use cache: remote";
  cacheTag(ANSWERS_TAG);
  cacheLife(SNAPSHOT_LIFE);
  return (await listAnswers(getDb())).map(answerView);
}

/**
 * Whether an idea or an answer waits for Plania, for /api/pending. Every write that changes it expires a tag, so the
 * entry lives a day: Plania asks every 30 s, and a short life would wake the database for the same «no».
 */
export async function readPending(): Promise<boolean> {
  "use cache: remote";
  cacheTag(IDEAS_TAG, ANSWERS_TAG);
  cacheLife({ stale: 0, revalidate: 86_400, expire: 604_800 });
  const [ideaRows, answerRows] = await runBatch(getDb(), (d) => [
    d.select({ id: ideas.id }).from(ideas).where(eq(ideas.status, "pending")).limit(1),
    d.select({ id: answers.id }).from(answers).where(eq(answers.status, "pending")).limit(1),
  ]);
  return ideaRows.length + answerRows.length > 0;
}

/** Whether the owner has a passkey, so the screen says it before they try to approve. Not cached: Salud changes it. */
export async function hasPasskey(userId: string): Promise<boolean> {
  const [row] = await getDb().select({ id: passkey.id }).from(passkey).where(eq(passkey.userId, userId)).limit(1);
  return !!row;
}

export type IdeaQuota = { used: number; limit: number; resetAt: Date | null };

/** How many of today's 20 ideas are spent (screen and MCP together) and when the window ends. */
export async function readIdeaQuota(): Promise<IdeaQuota> {
  "use cache: remote";
  cacheTag(IDEAS_TAG);
  cacheLife({ stale: 0, revalidate: 60, expire: 300 });
  const [row] = await getDb()
    .select({ count: rateLimit.count, start: rateLimit.lastRequest })
    .from(rateLimit)
    .where(eq(rateLimit.key, IDEAS_DAILY_KEY));
  const open = !!row && row.start > Date.now() - IDEAS_DAY_MS;
  return {
    used: open ? Math.min(row.count, IDEAS_PER_DAY) : 0,
    limit: IDEAS_PER_DAY,
    resetAt: open ? new Date(row.start + IDEAS_DAY_MS) : null,
  };
}

/** `dataAt` moves only when a snapshot with changes is stored (a heartbeat leaves the project rows alone). */
export type PulseRow = { syncAt: number | null; ok: boolean; dueAt: number | null; dataAt: number | null; waiting: number; ideasAt: number | null };

/** The few numbers the open tab polls for: when the last snapshot landed, what waits, when an idea or an answer last changed. */
export async function readPulse(): Promise<PulseRow> {
  "use cache: remote";
  cacheTag(SNAPSHOT_TAG, IDEAS_TAG, ANSWERS_TAG);
  cacheLife(SNAPSHOT_LIFE);
  const db = getDb();
  const [stateRows, waitingRows, ideaRows, answerRows] = await runBatch(db, (d) => [
    d.select({ at: syncState.lastSyncAt, ok: syncState.lastOk, due: syncState.nextBeatBy }).from(syncState).where(eq(syncState.id, 1)),
    d
      .select({
        n: sql<number>`coalesce(sum((${projects.data} -> 'te_toca' ->> 'count')::int), 0)::int`,
        at: sql<string | null>`max(${projects.snapshotAt})`,
      })
      .from(projects),
    d.select({ at: sql<string | null>`max(${ideas.updatedAt})` }).from(ideas),
    d.select({ at: sql<string | null>`max(${answers.updatedAt})` }).from(answers),
  ]);
  const ms = (v: string | null | undefined) => (v ? new Date(v).getTime() : null);
  const left = Math.max(ms(ideaRows[0]?.at) ?? 0, ms(answerRows[0]?.at) ?? 0);
  return {
    syncAt: stateRows[0]?.at?.getTime() ?? null,
    ok: stateRows[0]?.ok ?? false,
    dueAt: stateRows[0]?.due?.getTime() ?? null,
    dataAt: ms(waitingRows[0]?.at),
    waiting: waitingRows[0]?.n ?? 0,
    ideasAt: left || null,
  };
}
