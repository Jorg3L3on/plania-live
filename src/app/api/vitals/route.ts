import { getDb } from "@/db";
import { lightOrigin } from "@/lib/auth-config";
import { createVitalsRoute, insertVital } from "@/server/health";
import { hitRateLimit, VITALS_RATE_LIMIT } from "@/server/rate-limit";
import { getViewer } from "@/server/viewer";

/**
 * First-party web vitals from the owner's own screen (handler in `src/server/health.ts`). Session cookie only,
 * same origin, route patterns only. No third party sees them.
 */
export async function POST(request: Request) {
  return createVitalsRoute({
    access: async () => (await getViewer()).access,
    origin: lightOrigin(),
    rateLimit: () => hitRateLimit(getDb(), "vitals", VITALS_RATE_LIMIT),
    insert: (v) => insertVital(getDb(), v),
  })(request);
}
