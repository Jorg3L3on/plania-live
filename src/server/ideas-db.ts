import { and, desc, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { ideas, projects } from "@/db/schema";
import type { IdeaStore } from "./ideas";
import { IDEAS_DAY_MS, IDEAS_PER_DAY } from "./ideas";
import { hitRateLimit } from "./rate-limit";

/**
 * One counter for screen and MCP together. A counter (not a count of rows) so deleting a
 * pending idea doesn't hand its slot back.
 */
export const IDEAS_DAILY_KEY = "ideas:day";

/** The ideas inbox on Neon. */
export function dbIdeaStore(db: Db): IdeaStore {
  return {
    async projectExists(slug) {
      const [row] = await db.select({ slug: projects.slug }).from(projects).where(eq(projects.slug, slug)).limit(1);
      return !!row;
    },
    hitDailyLimit: (now) => hitRateLimit(db, IDEAS_DAILY_KEY, { limit: IDEAS_PER_DAY, windowMs: IDEAS_DAY_MS }, now.getTime()),
    async insert(idea) {
      const [row] = await db.insert(ideas).values({ ...idea, status: "pending" }).returning();
      return row;
    },
    list: (q) =>
      db
        .select()
        .from(ideas)
        .where(q.project ? eq(ideas.projectSlug, q.project) : undefined)
        .orderBy(desc(ideas.createdAt))
        .limit(q.limit),
    async deletePending(id) {
      const rows = await db
        .delete(ideas)
        .where(and(eq(ideas.id, id), eq(ideas.status, "pending")))
        .returning({ id: ideas.id });
      return rows.length > 0;
    },
  };
}
