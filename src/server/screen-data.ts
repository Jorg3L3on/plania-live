import "server-only";
import { and, asc, desc, eq, gte, lte, type SQL } from "drizzle-orm";
import { getDb, runBatch } from "@/db";
import { activity, projects, syncState } from "@/db/schema";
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
