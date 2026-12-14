import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getDb } from "@/db";
import { account, rateLimit, session, user, verification } from "@/db/schema";
import { isAllowedGithubId, parseAllowedGithubId } from "@/server/access";

const THIRTY_DAYS_S = 60 * 60 * 24 * 30;

/**
 * Plugins for the one auth instance. Phase 3 adds `mcp()` / `cimd()` here (before
 * `nextCookies()`, which must stay last) and their tables to `src/db/schema.ts`.
 */
function plugins() {
  return [nextCookies()];
}

function createAuth() {
  return betterAuth({
    appName: "Plania Light",
    baseURL: process.env.BETTER_AUTH_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: { user, session, account, verification, rateLimit },
    }),
    emailAndPassword: { enabled: false },
    socialProviders: {
      github: {
        clientId: process.env.GITHUB_CLIENT_ID ?? "",
        clientSecret: process.env.GITHUB_CLIENT_SECRET ?? "",
      },
    },
    user: {
      // Runs before a user is created and on every GitHub sign-in, with the raw GitHub
      // profile. Any account other than the allowed numeric id never gets a user row or a session.
      validateUserInfo: ({ source }) => {
        const allowed = parseAllowedGithubId(process.env.ALLOWED_GITHUB_USER_ID);
        const ok =
          source.method === "oauth" &&
          source.oauth?.providerId === "github" &&
          isAllowedGithubId(source.oauth.profile?.id, allowed);
        return ok ? undefined : { error: "no_access", errorDescription: "No tienes acceso" };
      },
    },
    account: { accountLinking: { enabled: false } },
    session: { expiresIn: THIRTY_DAYS_S, updateAge: 60 * 60 * 24 },
    // Secure, httpOnly, SameSite=Lax cookies; plain http only in local development.
    advanced: { useSecureCookies: process.env.NODE_ENV === "production" },
    // Serverless instances don't share memory, so Better Auth's own limiter counts in Postgres.
    rateLimit: { storage: "database", modelName: "rateLimit" },
    plugins: plugins(),
  });
}

let cached: ReturnType<typeof createAuth> | undefined;

/** Lazily created so `next build` and tests don't need a database or secrets. */
export function getAuth() {
  cached ??= createAuth();
  return cached;
}

export type Auth = ReturnType<typeof getAuth>;
