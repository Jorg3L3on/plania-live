import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Db } from "@/db";
import { rateLimit } from "@/db/schema";

export type RateLimitRule = { limit: number; windowMs: number };

/** /api/sync: Plania sends at most every 15 s (4/min) plus retries; 30/min per IP leaves room. */
export const SYNC_RATE_LIMIT: RateLimitRule = { limit: 30, windowMs: 60_000 };

/** /api/mcp: a Claude conversation calls a few tools in a burst; 120/min per IP is plenty. */
export const MCP_RATE_LIMIT: RateLimitRule = { limit: 120, windowMs: 60_000 };

export type RateLimitResult = { ok: true } | { ok: false; retryAfterS: number };

/** Pure decision, mirrored by the SQL in `hitRateLimit`: a new window starts once the old one has passed. */
export function decide(
  row: { count: number; windowStart: number },
  rule: RateLimitRule,
  now: number,
): RateLimitResult {
  if (row.count <= rule.limit) return { ok: true };
  const retryAfterMs = Math.max(0, row.windowStart + rule.windowMs - now);
  return { ok: false, retryAfterS: Math.max(1, Math.ceil(retryAfterMs / 1000)) };
}

/**
 * Fixed-window counter in Postgres, one atomic upsert per request (works on the Neon HTTP
 * driver and across serverless instances). `last_request` holds the window start for these keys.
 */
export async function hitRateLimit(db: Db, key: string, rule: RateLimitRule, now = Date.now()): Promise<RateLimitResult> {
  const expired = sql`${rateLimit.lastRequest} <= ${now - rule.windowMs}`;
  const [row] = await db
    .insert(rateLimit)
    .values({ id: randomUUID(), key, count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`case when ${expired} then 1 else ${rateLimit.count} + 1 end`,
        lastRequest: sql`case when ${expired} then ${now} else ${rateLimit.lastRequest} end`,
      },
    })
    .returning({ count: rateLimit.count, windowStart: rateLimit.lastRequest });
  return decide(row, rule, now);
}

/** Vercel sets x-forwarded-for to the real client address; first entry wins. */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "unknown";
}
