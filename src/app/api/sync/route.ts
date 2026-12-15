import { getDb } from "@/db";
import { applySnapshot, getLastAcceptedMs, recordSchemaMismatch } from "@/server/apply-snapshot";
import { clientIp, hitRateLimit, SYNC_RATE_LIMIT } from "@/server/rate-limit";
import { createSyncRoute } from "@/server/sync-route";

/**
 * Plania local's door: HMAC with PLANIA_LIGHT_SECRET only (pipeline in `src/server/sync-route.ts`).
 * The database is reached lazily, so a deploy without the secret answers 503 without touching it.
 */
export async function POST(request: Request) {
  return createSyncRoute({
    secret: process.env.PLANIA_LIGHT_SECRET,
    rateLimit: (req) => hitRateLimit(getDb(), `sync:${clientIp(req)}`, SYNC_RATE_LIMIT),
    lastAcceptedMs: () => getLastAcceptedMs(getDb()),
    recordSchemaMismatch: (version, ts) => recordSchemaMismatch(getDb(), version, ts),
    applySnapshot: (snap, ts) => applySnapshot(getDb(), snap, ts),
  })(request);
}
