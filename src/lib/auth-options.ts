import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { passkey } from "@better-auth/passkey";
import { betterAuth, type BetterAuthOptions, type BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { jwt, twoFactor } from "better-auth/plugins";
import { isOwnerEmail, isSessionOverAge, parseOwnerEmail } from "@/server/access";
import type { AuditKind } from "@/server/audit";
import type { RateLimitResult } from "@/server/rate-limit";
import {
  lockLengthMs,
  memorySignInThrottle,
  minutesFor,
  throttleDecision,
  type SignInThrottleStore,
} from "@/server/sign-in-throttle";
import { lightOrigin, mcpResourceUrl, OAUTH_SCOPES, passkeyRpId, validateRedirectUri } from "./auth-config";

const THIRTY_DAYS_S = 60 * 60 * 24 * 30;
const ONE_DAY_S = 60 * 60 * 24;
const DAY_MS = ONE_DAY_S * 1000;

/** Shared with `pnpm owner:set`, which refuses shorter passwords before touching the database. */
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

/** Unauthenticated dynamic client registration: at most this many a day in total (5 an hour per IP on top). */
export const REGISTRATIONS_PER_DAY = 20;

/**
 * What the auth instance needs from outside Better Auth. `src/lib/auth.ts` binds the Postgres versions;
 * tests use the in-memory defaults or their own spies.
 */
export type AuthDeps = {
  /** The account-wide sign-in counter (item 41). */
  throttle: SignInThrottleStore;
  /** Writes one audit row. `detail` is a fixed word or a number, never a value from the request. */
  audit: (kind: AuditKind, detail?: string | null) => Promise<void>;
  /** Counts one dynamic client registration against the daily total. */
  registrationQuota: (now: number) => Promise<RateLimitResult>;
  /** Deletes stale registered clients (no consent, no tokens, older than 24 h) before a new one is written. */
  pruneClients: (now: Date) => Promise<unknown>;
  now: () => number;
};

function memoryRegistrationQuota(): AuthDeps["registrationQuota"] {
  let windowStart = 0;
  let count = 0;
  return async (now) => {
    if (now - windowStart >= DAY_MS) {
      windowStart = now;
      count = 0;
    }
    count += 1;
    if (count <= REGISTRATIONS_PER_DAY) return { ok: true };
    return { ok: false, retryAfterS: Math.max(1, Math.ceil((windowStart + DAY_MS - now) / 1000)) };
  };
}

function defaultDeps(): AuthDeps {
  return {
    throttle: memorySignInThrottle(),
    audit: async () => {},
    registrationQuota: memoryRegistrationQuota(),
    pruneClients: async () => {},
    now: Date.now,
  };
}

const TWO_FACTOR_VERIFY = new Set(["/two-factor/verify-totp", "/two-factor/verify-backup-code"]);
/** Endpoints that add or read a second factor: only the owner's own session may use them. */
const OWNER_ONLY = new Set([
  "/passkey/generate-register-options",
  "/passkey/verify-registration",
  "/two-factor/enable",
  "/two-factor/get-totp-uri",
  "/two-factor/generate-backup-codes",
]);
/** Session endpoints that change something; an over-age session is ended there too, not only on pages. */
const SESSION_GUARDED = new Set([
  ...OWNER_ONLY,
  "/passkey/delete-passkey",
  "/two-factor/disable",
  "/oauth2/consent",
  "/revoke-other-sessions",
  "/revoke-session",
]);

function cookieNames(header: string | null | undefined): Set<string> {
  const names = new Set<string>();
  for (const part of (header ?? "").split(";")) {
    const name = part.split("=")[0]?.trim();
    if (name) names.add(name);
  }
  return names;
}

type HookCtx = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];

/**
 * The second step of a password sign-in: the browser holds the signed `two_factor` cookie that the password step
 * set, and no session (that step deleted it). Verifying a code from Salud while enabling TOTP has a session.
 */
function isTwoFactorSignIn(ctx: HookCtx): boolean {
  const names = cookieNames(ctx.headers?.get("cookie"));
  return names.has(ctx.context.createAuthCookie("two_factor").name) && !names.has(ctx.context.authCookies.sessionToken.name);
}

function lockedError(retryAfterS: number) {
  // No hint whether the password was right: the request is refused before it is checked.
  return new APIError(
    "TOO_MANY_REQUESTS",
    { code: "SIGN_IN_LOCKED", message: "Demasiados intentos.", retryAfter: retryAfterS },
    { "retry-after": String(retryAfterS) },
  );
}

/** `oauth_query` is the signed authorize request the consent page carries; its client_id says which client. */
function clientIdFromOAuthQuery(query: unknown): string | null {
  if (typeof query !== "string") return null;
  return new URLSearchParams(query).get("client_id");
}

/**
 * Light's own rules around Better Auth's endpoints: the account-wide sign-in throttle, the audit log, the limits
 * on open client registration and the owner-only second-factor endpoints. Listed after `twoFactor()` so its
 * after-hooks see a password sign-in that still needs a code as pending (no new session), and before `mcp()` so
 * a locked sign-in is refused before anything else runs.
 */
function lightGuard(deps: AuthDeps, env: NodeJS.ProcessEnv): BetterAuthPlugin {
  const owner = () => parseOwnerEmail(env.OWNER_EMAIL);

  const countFailure = async (detail: "password" | "totp") => {
    const row = await deps.throttle.recordFailure(deps.now());
    await deps.audit("sign_in_failed", detail);
    const lock = lockLengthMs(row.failures);
    if (lock > 0) await deps.audit("sign_in_locked", String(minutesFor(lock / 1000)));
  };
  const countSuccess = async (detail: "password" | "passkey" | "password+totp") => {
    await deps.throttle.reset();
    await deps.audit("sign_in", detail);
  };

  return {
    id: "light-guard",
    hooks: {
      before: [
        {
          // Password sign-in and its second step are refused while the account is locked. Passkeys are not.
          matcher: (ctx) => ctx.path === "/sign-in/email" || TWO_FACTOR_VERIFY.has(ctx.path ?? ""),
          handler: createAuthMiddleware(async (ctx) => {
            const isCode = TWO_FACTOR_VERIFY.has(ctx.path);
            if (isCode && !isTwoFactorSignIn(ctx)) return;
            const decision = throttleDecision(await deps.throttle.read(), deps.now());
            if (decision.locked) throw lockedError(decision.retryAfterS);
            // No «trust this device»: every password sign-in asks for the code.
            if (isCode) return { context: { body: { ...ctx.body, trustDevice: false } } };
          }),
        },
        {
          // Open registration stays as a fallback, within limits: 20 a day in total (5 an hour per IP is a
          // rate-limit rule), and stale unused registrations are pruned before a new row is written.
          matcher: (ctx) => ctx.path === "/oauth2/register",
          handler: createAuthMiddleware(async () => {
            const now = deps.now();
            const quota = await deps.registrationQuota(now);
            if (!quota.ok) {
              throw new APIError(
                "TOO_MANY_REQUESTS",
                { error: "too_many_requests", error_description: "Too many client registrations today" },
                { "retry-after": String(quota.retryAfterS) },
              );
            }
            await deps.pruneClients(new Date(now)).catch(() => undefined);
          }),
        },
        {
          matcher: (ctx) => SESSION_GUARDED.has(ctx.path ?? ""),
          handler: createAuthMiddleware(async (ctx) => {
            const current = await getSessionFromCtx(ctx);
            // Without a session the endpoint's own middleware answers 401.
            if (!current) return;
            if (isSessionOverAge(current.session.createdAt, deps.now())) {
              await ctx.context.internalAdapter.deleteSession(current.session.token).catch(() => undefined);
              throw new APIError("UNAUTHORIZED", { code: "SESSION_EXPIRED", message: "Unauthorized" });
            }
            if (OWNER_ONLY.has(ctx.path) && !isOwnerEmail(current.user.email, owner())) {
              throw new APIError("FORBIDDEN", { code: "OWNER_ONLY", message: "Forbidden" });
            }
          }),
        },
      ],
      after: [
        {
          matcher: (ctx) => ctx.path === "/sign-in/email",
          handler: createAuthMiddleware(async (ctx) => {
            const returned = ctx.context.returned;
            if (ctx.context.newSession) return countSuccess("password");
            // 401 = wrong email or password. A pending second step (twoFactorRedirect) is neither.
            if (isAPIError(returned) && returned.statusCode === 401) return countFailure("password");
          }),
        },
        {
          matcher: (ctx) => TWO_FACTOR_VERIFY.has(ctx.path ?? ""),
          handler: createAuthMiddleware(async (ctx) => {
            if (!isTwoFactorSignIn(ctx)) return;
            const returned = ctx.context.returned;
            if (ctx.context.newSession && !isAPIError(returned)) return countSuccess("password+totp");
            // A wrong code (TOTP or backup). An expired challenge is not a guess.
            const code = isAPIError(returned) ? (returned.body as { code?: string } | undefined)?.code : undefined;
            if (code === "INVALID_CODE" || code === "INVALID_BACKUP_CODE") return countFailure("totp");
          }),
        },
        {
          matcher: (ctx) => ctx.path === "/passkey/verify-authentication",
          handler: createAuthMiddleware(async (ctx) => {
            if (ctx.context.newSession && !isAPIError(ctx.context.returned)) await countSuccess("passkey");
          }),
        },
        {
          matcher: (ctx) =>
            ["/passkey/verify-registration", "/passkey/delete-passkey", "/sign-out", "/oauth2/register", "/oauth2/consent"].includes(
              ctx.path ?? "",
            ),
          handler: createAuthMiddleware(async (ctx) => {
            if (isAPIError(ctx.context.returned)) return;
            switch (ctx.path) {
              case "/passkey/verify-registration":
                return deps.audit("passkey_added");
              case "/passkey/delete-passkey":
                return deps.audit("passkey_removed");
              case "/sign-out":
                return deps.audit("sign_out");
              case "/oauth2/register":
                return deps.audit("oauth_client_registered", "registered");
              case "/oauth2/consent": {
                if (ctx.body?.accept !== true) return;
                const clientId = clientIdFromOAuthQuery(ctx.body?.oauth_query);
                const client = clientId
                  ? await ctx.context.adapter
                      .findOne<{ clientDiscoveryId?: string | null }>({
                        model: "oauthClient",
                        where: [{ field: "clientId", value: clientId }],
                      })
                      .catch(() => null)
                  : null;
                return deps.audit("oauth_grant", client?.clientDiscoveryId === "cimd" ? "cimd" : "registered");
              }
            }
          }),
        },
      ],
    },
  } satisfies BetterAuthPlugin;
}

/**
 * Plugins for the one auth instance. `nextCookies()` must stay last.
 *
 * - `jwt()` signs access tokens and serves `/api/auth/jwks`; its own `/token` route and
 *   `set-auth-jwt` header are off (Light hands out no session JWTs).
 * - `twoFactor()`: TOTP (and backup codes) as the second step after the password, once the owner turns it on in
 *   Salud. No «trust this device» (`lightGuard` strips it).
 * - `passkey()`: sign in with a passkey instead of the password. Registering one needs the owner's signed-in,
 *   fresh session (`requireSession`, the default, kept on: no passkey-first sign-up) and user verification.
 * - `mcp()` is the OAuth 2.1 provider for `/api/mcp`: PKCE S256, tokens audience-bound to
 *   the MCP URL, RFC 9728 metadata. Sign-in goes to `/login` (email and password, one owner) and
 *   approval to `/consent`.
 * - `cimd()` lets Claude identify itself with a Client ID Metadata Document (preferred);
 *   open dynamic client registration stays on only as a fallback for older clients.
 */
function plugins(env: NodeJS.ProcessEnv, deps: AuthDeps) {
  return [
    jwt({ disableSettingJwtHeader: true }),
    twoFactor({ issuer: "Plania Light" }),
    passkey({
      rpID: passkeyRpId(env),
      rpName: "Plania Light",
      origin: lightOrigin(env),
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
      registration: { requireSession: true },
    }),
    lightGuard(deps, env),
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
 * Drizzle adapter (Postgres) and the Postgres-backed `deps`; tests pass the memory adapter.
 */
export function buildAuth(
  database: BetterAuthOptions["database"],
  env: NodeJS.ProcessEnv = process.env,
  overrides: Partial<AuthDeps> = {},
) {
  const deps: AuthDeps = { ...defaultDeps(), ...overrides };
  const isOwnerUser = async (
    userId: string,
    adapter: { findUserById: (id: string) => Promise<{ email: string } | null> },
  ) => isOwnerEmail((await adapter.findUserById(userId))?.email, parseOwnerEmail(env.OWNER_EMAIL));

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
    session: {
      expiresIn: THIRTY_DAYS_S,
      updateAge: ONE_DAY_S,
      // Signed (HMAC, "compact") copy of the session in a cookie for 5 minutes, so most requests skip the
      // session query. The price: a session revoked elsewhere («Cerrar las demás», a new password, the 90-day
      // cap) can keep working for up to 5 more minutes on the device that holds it. `OWNER_EMAIL` is still
      // checked on every request (`getViewer`).
      cookieCache: { enabled: true, maxAge: 5 * 60, strategy: "compact" },
    },
    databaseHooks: {
      user: {
        create: {
          // No HTTP endpoint may create a user (sign-up is off; passkeys and two-factor need an existing one).
          // `pnpm owner:set` calls the adapter outside any endpoint, where the context is null.
          before: async (_user, ctx) => (ctx ? false : undefined),
        },
        update: {
          before: async (data) => {
            if (data.twoFactorEnabled === true) await deps.audit("two_factor_on");
            if (data.twoFactorEnabled === false) await deps.audit("two_factor_off");
          },
        },
      },
      session: {
        create: {
          // A passkey or a second factor never signs in anyone but the owner.
          before: async (session, ctx) => {
            const path = ctx?.path ?? "";
            if (!path.startsWith("/passkey/") && !path.startsWith("/two-factor/")) return;
            if (!(await isOwnerUser(session.userId, ctx!.context.internalAdapter))) return false;
          },
        },
      },
    },
    // Secure, httpOnly, SameSite=Lax cookies; plain http only in local development.
    advanced: { useSecureCookies: env.NODE_ENV === "production" },
    // Serverless instances don't share memory, so Better Auth's own limiter counts in Postgres.
    rateLimit: {
      enabled: env.NODE_ENV === "production",
      storage: "database",
      modelName: "rateLimit",
      customRules: {
        // Password guessing: 5 tries per 15 minutes per IP (Better Auth's default is 3 per 10 s).
        "/sign-in/email": { window: 15 * 60, max: 5 },
        // Open client registration (fallback for clients without CIMD): 5 an hour per IP.
        "/oauth2/register": { window: 60 * 60, max: 5 },
        // Better Auth deletes every `rate_limit` row idle for longer than its longest window. This daily rule
        // (a sane cap on its own) stretches that to 24 h, the horizon of Light's own counters in the same table
        // (`ideas:day`, `stat:syncs`, the daily registration total, `signin:account`).
        "/two-factor/enable": { window: ONE_DAY_S, max: 10 },
      },
    },
    plugins: plugins(env, deps),
  });
}

export type Auth = ReturnType<typeof buildAuth>;
