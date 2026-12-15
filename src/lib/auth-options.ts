import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { jwt } from "better-auth/plugins";
import { mcpResourceUrl, OAUTH_SCOPES, validateRedirectUri } from "./auth-config";

const THIRTY_DAYS_S = 60 * 60 * 24 * 30;

/** Shared with `pnpm owner:set`, which refuses shorter passwords before touching the database. */
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

/**
 * Plugins for the one auth instance. `nextCookies()` must stay last.
 *
 * - `jwt()` signs access tokens and serves `/api/auth/jwks`; its own `/token` route and
 *   `set-auth-jwt` header are off (Light hands out no session JWTs).
 * - `mcp()` is the OAuth 2.1 provider for `/api/mcp`: PKCE S256, tokens audience-bound to
 *   the MCP URL, RFC 9728 metadata. Sign-in goes to `/login` (email and password, one owner) and
 *   approval to `/consent`.
 * - `cimd()` lets Claude identify itself with a Client ID Metadata Document (preferred);
 *   open dynamic client registration stays on only as a fallback for older clients.
 */
function plugins(env: NodeJS.ProcessEnv) {
  return [
    jwt({ disableSettingJwtHeader: true }),
    mcp({
      resource: mcpResourceUrl(env),
      loginPage: "/login",
      consentPage: "/consent",
      scopes: OAUTH_SCOPES,
      validateRedirectUri,
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      // Claude Code and other native clients often omit application_type with a loopback callback.
      clientRegistrationDefaultApplicationType: "infer",
      // Public clients (no secret, PKCE only) are what Claude uses.
      advertisedMetadata: {
        token_endpoint_auth_methods_supported: ["none", "client_secret_basic", "client_secret_post"],
      },
    }),
    cimd({ fetchClientMetadataResource, metadataProfile: "mcp-2026-07-28" }),
    nextCookies(),
  ];
}

/**
 * Builds the Better Auth instance around a database adapter. `src/lib/auth.ts` passes the
 * Drizzle adapter (Postgres); tests pass the memory adapter.
 */
export function buildAuth(database: BetterAuthOptions["database"], env: NodeJS.ProcessEnv = process.env) {
  return betterAuth({
    appName: "Plania Light",
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database,
    // `/token`: the jwt plugin's session-JWT endpoint; not needed, and it would mint tokens
    // outside OAuth. The rest: no sign-up, reset, email change or self-delete from the web.
    disabledPaths: [
      "/token",
      "/sign-up/email",
      "/request-password-reset",
      "/reset-password",
      "/change-email",
      "/delete-user",
    ],
    // The one way in. Nobody can sign up or reset a password through the web: the owner's user
    // is made (and its password changed) only by `pnpm owner:set`, straight in the database.
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: MAX_PASSWORD_LENGTH,
    },
    account: { accountLinking: { enabled: false } },
    session: { expiresIn: THIRTY_DAYS_S, updateAge: 60 * 60 * 24 },
    // Secure, httpOnly, SameSite=Lax cookies; plain http only in local development.
    advanced: { useSecureCookies: env.NODE_ENV === "production" },
    // Serverless instances don't share memory, so Better Auth's own limiter counts in Postgres.
    rateLimit: {
      storage: "database",
      modelName: "rateLimit",
      // Password guessing: 5 tries per 15 minutes per IP (Better Auth's default is 3 per 10 s).
      customRules: { "/sign-in/email": { window: 15 * 60, max: 5 } },
    },
    plugins: plugins(env),
  });
}

export type Auth = ReturnType<typeof buildAuth>;
