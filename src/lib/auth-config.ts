/**
 * Pure settings for the MCP door (`/api/mcp`), kept apart from `auth.ts` so tests and
 * route handlers can import them without building the auth instance.
 */

/** Light's public origin, no trailing slash. `BETTER_AUTH_URL` in every environment. */
export function lightOrigin(env: NodeJS.ProcessEnv = process.env): string {
  return (env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}

/** The MCP resource identifier: exactly the URL Claude connects to. Tokens are audience-bound to it. */
export function mcpResourceUrl(env: NodeJS.ProcessEnv = process.env): string {
  return `${lightOrigin(env)}/api/mcp`;
}

/** WebAuthn relying party ID: the host of `BETTER_AUTH_URL` (no port). Passkeys made for it work only there. */
export function passkeyRpId(env: NodeJS.ProcessEnv = process.env): string {
  return new URL(lightOrigin(env)).hostname;
}

/**
 * Browsers run WebAuthn only in a secure context: https, or `localhost` in development. On a plain-http
 * deploy the passkey panel says so instead of offering a button that can only fail.
 */
export function passkeysAvailable(env: NodeJS.ProcessEnv = process.env): boolean {
  const url = new URL(lightOrigin(env));
  return url.protocol === "https:" || url.hostname === "localhost";
}

/** Read scope for the six tools. Phase 4's `add_idea` can stay under it (the only write is an idea). */
export const MCP_SCOPE = "plania:read";

/** Scopes the provider knows. `offline_access` gives Claude a refresh token (30 days). */
export const OAUTH_SCOPES = ["openid", "profile", "email", "offline_access", MCP_SCOPE];

/** Claude's web connector callback (claude.ai, and claude.com in case Claude moves it). */
export const CLAUDE_CALLBACKS = new Set([
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
]);

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function isLoopbackRedirect(uri: string): boolean {
  try {
    const url = new URL(uri);
    return url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

/**
 * Where Light may send an authorization code: Claude's web callback, or `localhost` /
 * `127.0.0.1` on any port (Claude Code). Anything else is refused even if a client
 * registered it, so a stranger's client can never receive a code.
 */
export function isAllowedRedirectUri(uri: string): boolean {
  if (uri.includes("#")) return false;
  return CLAUDE_CALLBACKS.has(uri) || isLoopbackRedirect(uri);
}

/**
 * `validateRedirectUri` for the OAuth provider: Better Auth's own match (exact, except that a
 * registered loopback URI may use another port, RFC 8252 §7.3) AND our allowlist.
 */
export function validateRedirectUri(uri: string, _registered: readonly string[], defaultResult: boolean): boolean {
  return defaultResult && isAllowedRedirectUri(uri);
}
