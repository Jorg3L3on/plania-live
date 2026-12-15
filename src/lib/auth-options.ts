import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { jwt } from "better-auth/plugins";
import { isAllowedGithubId, parseAllowedGithubId } from "@/server/access";
import { mcpResourceUrl, OAUTH_SCOPES, validateRedirectUri } from "./auth-config";

const THIRTY_DAYS_S = 60 * 60 * 24 * 30;

/**
 * Plugins for the one auth instance. `nextCookies()` must stay last.
 *
 * - `jwt()` signs access tokens and serves `/api/auth/jwks`; its own `/token` route and
 *   `set-auth-jwt` header are off (Light hands out no session JWTs).
 * - `mcp()` is the OAuth 2.1 provider for `/api/mcp`: PKCE S256, tokens audience-bound to
 *   the MCP URL, RFC 9728 metadata. Sign-in goes to `/login` (GitHub, one allowed id) and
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
 * Drizzle/Neon adapter; tests pass the memory adapter.
 */
export function buildAuth(database: BetterAuthOptions["database"], env: NodeJS.ProcessEnv = process.env) {
  return betterAuth({
    appName: "Plania Light",
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database,
    // The jwt plugin's session-JWT endpoint: not needed, and it would mint tokens outside OAuth.
    disabledPaths: ["/token"],
    emailAndPassword: { enabled: false },
    socialProviders: {
      github: {
        clientId: env.GITHUB_CLIENT_ID ?? "",
        clientSecret: env.GITHUB_CLIENT_SECRET ?? "",
      },
    },
    user: {
      // Runs before a user is created and on every GitHub sign-in, with the raw GitHub
      // profile. Any account other than the allowed numeric id never gets a user row or a session.
      validateUserInfo: ({ source }) => {
        const allowed = parseAllowedGithubId(env.ALLOWED_GITHUB_USER_ID);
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
    advanced: { useSecureCookies: env.NODE_ENV === "production" },
    // Serverless instances don't share memory, so Better Auth's own limiter counts in Postgres.
    rateLimit: { storage: "database", modelName: "rateLimit" },
    plugins: plugins(env),
  });
}

export type Auth = ReturnType<typeof buildAuth>;
