import { revalidateTag } from "next/cache";
import { after } from "next/server";
import { getDb } from "@/db";
import { applySnapshot, claimRequestTs, recordSchemaMismatch, recordSyncRejected } from "@/server/apply-snapshot";
import { ANSWERS_TAG, IDEAS_TAG, SNAPSHOT_TAG } from "@/server/cache-tags";
import { sendWaitingPush } from "@/server/push";
import { clientIp, hitRateLimit, SYNC_RATE_LIMIT } from "@/server/rate-limit";
import { createSyncRoute } from "@/server/sync-route";

/**
 * Plania local's door: HMAC with PLANIA_LIGHT_SECRET (or, while rotating, PLANIA_LIGHT_SECRET_NEXT) only
 * (pipeline in `src/server/sync-route.ts`). The database is reached lazily, so a deploy without the secret
 * answers 503 without touching it.
 */
export async function POST(request: Request) {
  return createSyncRoute({
    secret: process.env.PLANIA_LIGHT_SECRET,
    secretNext: process.env.PLANIA_LIGHT_SECRET_NEXT,
    rateLimit: (req) => hitRateLimit(getDb(), `sync:${clientIp(req)}`, SYNC_RATE_LIMIT),
    claimRequestTs: (ts) => claimRequestTs(getDb(), ts),
    recordSchemaMismatch: (version) => recordSchemaMismatch(getDb(), version),
    applySnapshot: (snap, ts, prev) => applySnapshot(getDb(), snap, ts, new Date(), prev),
    recordRejected: (kind, detail) => recordSyncRejected(getDb(), kind, detail),
    afterStored: ({ ideasChanged, answersChanged, push }) => {
      // In a Route Handler `updateTag` is not available; `{ expire: 0 }` expires the cached reads at once, so
      // the next screen request reads the new snapshot (node_modules/next/dist/docs/.../revalidateTag.md).
      revalidateTag(SNAPSHOT_TAG, { expire: 0 });
      if (ideasChanged) revalidateTag(IDEAS_TAG, { expire: 0 });
      if (answersChanged) revalidateTag(ANSWERS_TAG, { expire: 0 });
      // After the response is sent: a slow push service never delays Plania's sync.
      if (push) after(() => sendWaitingPush(getDb(), push));
    },
  })(request);
}
