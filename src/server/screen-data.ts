import "server-only";
import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { projects, syncState } from "@/db/schema";

export type SyncStateRow = typeof syncState.$inferSelect;
export type ProjectRow = typeof projects.$inferSelect;

/** Read-only: the home screen never writes. */
export async function getHomeData(): Promise<{ state: SyncStateRow | null; projects: ProjectRow[] }> {
  const db = getDb();
  const [stateRows, projectRows] = await db.batch([
    db.select().from(syncState).where(eq(syncState.id, 1)),
    db.select().from(projects).orderBy(asc(projects.paused), desc(projects.changedAt)),
  ]);
  return { state: stateRows[0] ?? null, projects: projectRows };
}

export async function getProjectPage(slug: string): Promise<{ state: SyncStateRow | null; project: ProjectRow | null }> {
  const db = getDb();
  const [stateRows, projectRows] = await db.batch([
    db.select().from(syncState).where(eq(syncState.id, 1)),
    db.select().from(projects).where(eq(projects.slug, slug)).limit(1),
  ]);
  return { state: stateRows[0] ?? null, project: projectRows[0] ?? null };
}
