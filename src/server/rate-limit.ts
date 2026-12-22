import { createHash, randomUUID } from "node:crypto";
import { lt, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { rateLimit } from "@/db/schema";

export type RateLimitRule = { limit: number; windowMs: number };

/** /api/sync: Plania sends at most every 15 s (4/min) plus retries; 30/min per IP leaves room. */
export const SYNC_RATE_LIMIT: RateLimitRule = { limit: 30, windowMs: 60_000 };

/** /api/photos: up to 12 per sync, one request each. */
export const PHOTO_RATE_LIMIT: RateLimitRule = { limit: 120, windowMs: 60_000 };

/** /api/mcp: a Claude conversation calls a few tools in a burst; 120/min per IP is plenty. */
export const MCP_RATE_LIMIT: RateLimitRule = { limit: 120, windowMs: 60_000 };

/**
 * /api/mcp, per access-token subject and client, after the token verifies: one Claude conversation stays well
 * under it; a leaked token can't use the whole IP budget from many addresses.
 */
export const MCP_TOKEN_RATE_LIMIT: RateLimitRule = { limit: 60, windowMs: 60_000 };

/** /api/vitals: the screen reports a handful of metrics per page view. */
export const VITALS_RATE_LIMIT: RateLimitRule = { limit: 60, windowMs: 60_000 };

/**
 * A counter key for identifiers that shouldn't sit in `rate_limit.key` in clear (a token's subject and client):
 * `<prefix>:<sha256 of the parts>`. The parts are joined with a separator that can't appear in them unnoticed.
 */
export function hashedKey(prefix: string, ...parts: string[]): string {
  return `${prefix}:${createHash("sha256").update(parts.map((p) => `${p.length}:${p}`).join("|")).digest("hex")}`;
}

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
 * The longest window any key uses (`ideas:day`, `stat:syncs`). A row whose window started
 * before this is expired whatever its key, so it can be deleted (`pruneRateLimits`).
 */
export const RATE_LIMIT_MAX_WINDOW_MS = 86_400_000;

/**
 * The upsert behind `hitRateLimit`, as a query (so `applySnapshot` can put it in its batch).
 * `last_request` holds the window start for these keys.
 */
export function rateLimitUpsert(db: Db, key: string, rule: RateLimitRule, now: number) {
  const expired = sql`${rateLimit.lastRequest} <= ${now - rule.windowMs}`;
  return db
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
}

/**
 * Fixed-window counter in Postgres, one atomic upsert per request (works on the Neon HTTP
 * driver and across serverless instances).
 */
export async function hitRateLimit(db: Db, key: string, rule: RateLimitRule, now = Date.now()): Promise<RateLimitResult> {
  const [row] = await rateLimitUpsert(db, key, rule, now);
  return decide(row, rule, now);
}

/**
 * Deletes counters whose window ended (every key's window is at most a day; Better Auth's own
 * keys use 10 s and store the last request time, which is older still). Keeps `rate_limit`
 * from growing with every new IP. Runs with each sync.
 */
export function pruneRateLimits(db: Db, now: number) {
  return db.delete(rateLimit).where(lt(rateLimit.lastRequest, now - RATE_LIMIT_MAX_WINDOW_MS));
}

/** Vercel sets x-forwarded-for to the real client address; first entry wins. */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "unknown";
}
