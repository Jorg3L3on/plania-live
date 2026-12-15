import "server-only";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { getDb } from "@/db";
import { authSchema } from "@/db/schema";
import { recordAudit } from "@/server/audit";
import { hitRateLimit } from "@/server/rate-limit";
import { pruneStaleOAuthClients } from "@/server/security";
import { dbSignInThrottle } from "@/server/sign-in-throttle";
import { buildAuth, REGISTRATIONS_PER_DAY, type Auth } from "./auth-options";

/**
 * Options and plugins live in `auth-options.ts` (shared with tests); this file binds them to the app database:
 * the Drizzle adapter, the account-wide sign-in counter, the audit log and the open-registration limits.
 */
function createAuth(): Auth {
  const db = getDb();
  return buildAuth(drizzleAdapter(db, { provider: "pg", schema: authSchema }), process.env, {
    throttle: dbSignInThrottle(db),
    audit: (kind, detail) => recordAudit(db, kind, detail),
    registrationQuota: (now) =>
      hitRateLimit(db, "oauth:register:day", { limit: REGISTRATIONS_PER_DAY, windowMs: 86_400_000 }, now),
    pruneClients: (now) => pruneStaleOAuthClients(db, now),
  });
}

let cached: Auth | undefined;

/** Lazily created so `next build` and tests don't need a database or secrets. */
export function getAuth(): Auth {
  cached ??= createAuth();
  return cached;
}

export type { Auth };
