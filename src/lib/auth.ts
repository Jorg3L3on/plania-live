import "server-only";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { getDb } from "@/db";
import { authSchema } from "@/db/schema";
import { buildAuth, type Auth } from "./auth-options";

/** Options and plugins live in `auth-options.ts` (shared with tests); this file binds them to the app database through the Drizzle adapter. */
function createAuth(): Auth {
  return buildAuth(drizzleAdapter(getDb(), { provider: "pg", schema: authSchema }));
}

let cached: Auth | undefined;

/** Lazily created so `next build` and tests don't need a database or secrets. */
export function getAuth(): Auth {
  cached ??= createAuth();
  return cached;
}

export type { Auth };
