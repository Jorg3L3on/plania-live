/**
 * The /api/mcp door end to end, in process: a memory-backed Better Auth instance with the
 * real plugin configuration, the real MCP handler and fixture data. No network, no database server.
 */
import { createHash, createHmac, randomBytes } from "node:crypto";
import { memoryAdapter } from "better-auth/adapters/memory";
import { getAuthTables } from "better-auth/db";
import { beforeAll, describe, expect, it } from "vitest";
import { authSchema } from "@/db/schema";
import { mcpResourceUrl } from "@/lib/auth-config";
import { buildAuth, type Auth } from "@/lib/auth-options";
import type { AuditKind } from "@/server/audit";
import { memoryIdeaStore } from "@/server/ideas-memory";
import { FIXTURE_NOW, fixtureReader } from "./fixtures";
import { createMcpRoute, mcpTokenKey } from "./handler";

const ORIGIN = "http://localhost:3000";
const MCP_URL = `${ORIGIN}/api/mcp`;
const CLAUDE_CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const SECRET = "test-secret-".padEnd(48, "x");

const env = {
  BETTER_AUTH_URL: ORIGIN,
  BETTER_AUTH_SECRET: SECRET,
  OWNER_EMAIL: "owner@example.com",
  NODE_ENV: "test",
} as NodeJS.ProcessEnv;

let auth: Auth;
let route: (request: Request) => Promise<Response>;
let ownerCookie: string;
let strangerCookie: string;
const owners = new Set<string>();
const audits: { kind: AuditKind; detail: string | null }[] = [];

async function sessionCookie(email: string): Promise<{ cookie: string; userId: string }> {
  const ctx = await auth.$context;
  // Written straight to the store (sign-up is off). A "stranger" stands for a user left over
  // after OWNER_EMAIL changed. Email sign-in itself is covered in owner-account.test.ts.
  const now = new Date();
  const user = await ctx.adapter.create<{ id: string }>({
    model: "user",
    data: { email, name: email, emailVerified: true, createdAt: now, updatedAt: now },
  });
  await ctx.internalAdapter.linkAccount({ userId: user.id, providerId: "credential", accountId: user.id });
  const session = await ctx.internalAdapter.createSession(user.id);
  const sig = createHmac("sha256", SECRET).update(session.token).digest("base64");
  return { cookie: `better-auth.session_token=${encodeURIComponent(`${session.token}.${sig}`)}`, userId: user.id };
}

const call = (path: string, init?: RequestInit) => auth.handler(new Request(`${ORIGIN}${path}`, init));

function pkce() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

async function registerClient(redirectUris: string[]): Promise<string> {
  const res = await call("/api/auth/oauth2/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "Test MCP client",
      redirect_uris: redirectUris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    }),
  });
  expect(res.status, await res.clone().text()).toBeLessThan(300);
  return (await res.json()).client_id;
}

function authorizeUrl(clientId: string, redirectUri: string, challenge: string) {
  const q = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: "plania:read offline_access",
    state: "st",
    code_challenge: challenge,
    code_challenge_method: "S256",
    resource: MCP_URL,
  });
  return `/api/auth/oauth2/authorize?${q}`;
}

/** Runs authorize → consent → token for a session cookie; returns the token response. */
async function getTokens(cookie: string, redirectUri = CLAUDE_CALLBACK) {
  const clientId = await registerClient([redirectUri]);
  const { verifier, challenge } = pkce();

  const authz = await call(authorizeUrl(clientId, redirectUri, challenge), { headers: { cookie } });
  const consentLocation = authz.headers.get("location");
  expect(consentLocation, await authz.clone().text()).toContain("/consent?");
  const oauthQuery = new URL(consentLocation!, ORIGIN).search.slice(1);

  const consent = await call("/api/auth/oauth2/consent", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ accept: true, oauth_query: oauthQuery }),
  });
  const consentBody = await consent.json();
  const code = new URL(consentBody.url).searchParams.get("code");
  expect(code, JSON.stringify(consentBody)).toBeTruthy();

  const token = await call("/api/auth/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: code!,
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: verifier,
      resource: MCP_URL,
    }),
  });
  const body = await token.json();
  expect(token.status, JSON.stringify(body)).toBe(200);
  return { ...body, client_id: clientId } as { access_token: string; refresh_token?: string; token_type: string; client_id: string };
}

function mcpRequest(body: object, token?: string) {
  return new Request(MCP_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

/** JSON or a single SSE `data:` frame. */
async function readRpc(res: Response) {
  const text = await res.text();
  const data = text.trimStart().startsWith("{") ? text : text.split("\n").find((l) => l.startsWith("data:"))?.slice(5);
  return JSON.parse(data ?? "null");
}

beforeAll(async () => {
  auth = buildAuth(memoryAdapter(Object.fromEntries(Object.keys(authSchema).map((k) => [k, []]))), env, {
    audit: async (kind, detail) => {
      audits.push({ kind, detail: detail ?? null });
    },
  });
  route = createMcpRoute({
    auth,
    resource: mcpResourceUrl(env),
    reader: fixtureReader(),
    ideas: memoryIdeaStore({ projects: ["filo"] }),
    isOwner: async (userId) => owners.has(userId),
    now: () => FIXTURE_NOW,
  });
  const owner = await sessionCookie("owner@example.com");
  owners.add(owner.userId);
  ownerCookie = owner.cookie;
  strangerCookie = (await sessionCookie("stranger@example.com")).cookie;
});

describe("Drizzle schema", () => {
  it("has a table for every model Better Auth uses", () => {
    expect(Object.keys(authSchema).sort()).toEqual(Object.keys(getAuthTables(auth.options)).sort());
  });
});

describe("without a token", () => {
  it("answers 401 with a Bearer challenge pointing at the protected-resource metadata", async () => {
    const res = await route(mcpRequest({ jsonrpc: "2.0", id: 1, method: "tools/list" }));
    expect(res.status).toBe(401);
    const challenge = res.headers.get("www-authenticate") ?? "";
    expect(challenge).toMatch(/^Bearer /);
    expect(challenge).toContain(`resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/api/mcp"`);
    expect(challenge).toContain('scope="plania:read offline_access"');
  });

  it("ignores a session cookie", async () => {
    const req = mcpRequest({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    req.headers.set("cookie", ownerCookie);
    expect((await route(req)).status).toBe(401);
  });

  it("rejects a token that isn't one", async () => {
    const res = await route(mcpRequest({ jsonrpc: "2.0", id: 1, method: "tools/list" }, "not-a-jwt"));
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain('error="invalid_token"');
  });

  it("is rate limited before anything else", async () => {
    const limited = createMcpRoute({
      auth,
      resource: MCP_URL,
      reader: fixtureReader(),
    ideas: memoryIdeaStore({ projects: ["filo"] }),
      isOwner: async () => true,
      rateLimit: async () => ({ ok: false, retryAfterS: 7 }),
    });
    const res = await limited(mcpRequest({ jsonrpc: "2.0", id: 1, method: "tools/list" }));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("7");
  });
});

describe("discovery", () => {
  it("serves protected-resource metadata at the path the 401 names, and at the root", async () => {
    for (const path of ["/.well-known/oauth-protected-resource/api/mcp", "/.well-known/oauth-protected-resource"]) {
      const res = await call(path);
      expect(res.status, path).toBe(200);
      const meta = await res.json();
      expect(meta.resource).toBe(MCP_URL);
      expect(meta.authorization_servers[0]).toBe(`${ORIGIN}/api/auth`);
      expect(meta.scopes_supported).toEqual(["plania:read"]);
    }
  });

  it("serves authorization-server metadata that Claude can use", async () => {
    const res = await call("/.well-known/oauth-authorization-server/api/auth");
    expect(res.status).toBe(200);
    const meta = await res.json();
    expect(meta.issuer).toBe(`${ORIGIN}/api/auth`);
    expect(meta.authorization_endpoint).toBe(`${ORIGIN}/api/auth/oauth2/authorize`);
    expect(meta.token_endpoint).toBe(`${ORIGIN}/api/auth/oauth2/token`);
    expect(meta.code_challenge_methods_supported).toEqual(["S256"]);
    expect(meta.client_id_metadata_document_supported).toBe(true);
    expect(meta.token_endpoint_auth_methods_supported).toContain("none");
    // Dynamic registration stays available as a fallback for clients without CIMD.
    expect(meta.registration_endpoint).toBe(`${ORIGIN}/api/auth/oauth2/register`);
  });
});

describe("authorization", () => {
  it("sends a visitor without a session to Light's sign-in page", async () => {
    const clientId = await registerClient([CLAUDE_CALLBACK]);
    const res = await call(authorizeUrl(clientId, CLAUDE_CALLBACK, pkce().challenge));
    expect(res.headers.get("location")).toMatch(/^\/login\?|^http:\/\/localhost:3000\/login\?/);
  });

  it("refuses a redirect URI outside Claude's callback and loopback", async () => {
    const evil = "https://evil.example/callback";
    const clientId = await registerClient([evil]);
    const res = await call(authorizeUrl(clientId, evil, pkce().challenge), { headers: { cookie: ownerCookie } });
    expect(res.headers.get("location") ?? "").not.toContain("evil.example");
    expect(res.headers.get("location") ?? "").not.toContain("/consent");
  });

  it("accepts Claude Code's loopback callback on any port", async () => {
    const clientId = await registerClient(["http://127.0.0.1/callback"]);
    const res = await call(authorizeUrl(clientId, "http://127.0.0.1:53682/callback", pkce().challenge), {
      headers: { cookie: ownerCookie },
    });
    expect(res.headers.get("location")).toContain("/consent?");
  });

  it("issues an access token for the MCP URL through a form-encoded token request", async () => {
    const tokens = await getTokens(ownerCookie);
    expect(tokens.token_type.toLowerCase()).toBe("bearer");
    expect(tokens.refresh_token).toBeTruthy();
    const payload = JSON.parse(Buffer.from(tokens.access_token.split(".")[1], "base64url").toString());
    expect(payload.aud === MCP_URL || (Array.isArray(payload.aud) && payload.aud.includes(MCP_URL))).toBe(true);
    expect(payload.iss).toBe(`${ORIGIN}/api/auth`);
  });
});

describe("with a token", () => {
  let ownerToken: string;
  beforeAll(async () => {
    ownerToken = (await getTokens(ownerCookie)).access_token;
  });

  it("lists the six read tools marked read-only, and add_idea as the one write", async () => {
    const res = await route(mcpRequest({ jsonrpc: "2.0", id: 1, method: "tools/list" }, ownerToken));
    expect(res.status).toBe(200);
    const { result } = await readRpc(res);
    const tools = result.tools as { name: string; annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean } }[];
    expect(tools.map((t) => t.name).sort()).toEqual(
      ["add_idea", "get_project", "list_ideas", "list_projects", "recent_activity", "sync_status", "whats_running"].sort(),
    );
    for (const t of tools) {
      expect(t.annotations?.readOnlyHint, t.name).toBe(t.name !== "add_idea");
      expect(t.annotations?.destructiveHint, t.name).toBe(false);
    }
  });

  it("answers a tool call with snapshot_at", async () => {
    const res = await route(
      mcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "sync_status", arguments: {} } }, ownerToken),
    );
    const { result } = await readRpc(res);
    const body = JSON.parse(result.content[0].text);
    expect(body.snapshot_at).toBe("2026-12-14T11:55:00.000Z");
    expect(body.current).toBe(true);
  });

  it("refuses a token whose user is not the owner", async () => {
    const strangerToken = (await getTokens(strangerCookie)).access_token;
    const res = await route(mcpRequest({ jsonrpc: "2.0", id: 3, method: "tools/list" }, strangerToken));
    expect(res.status).toBe(403);
  });

  it("limits per token after it verifies, keyed by a hash of subject and client, and audits the refusal", async () => {
    const keys: string[] = [];
    const rejected: string[] = [];
    const limited = createMcpRoute({
      auth,
      resource: mcpResourceUrl(env),
      reader: fixtureReader(),
      ideas: memoryIdeaStore({ projects: ["filo"] }),
      isOwner: async (userId) => owners.has(userId),
      tokenRateLimit: async (key) => (keys.push(key), { ok: false, retryAfterS: 12 }),
      onRejected: async (reason) => void rejected.push(reason),
    });
    const res = await limited(mcpRequest({ jsonrpc: "2.0", id: 5, method: "tools/list" }, ownerToken));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("12");
    expect((await res.json()).error.message).toBe("rate_limited");
    expect(rejected).toEqual(["token_rate_limited"]);

    const claims = JSON.parse(Buffer.from(ownerToken.split(".")[1], "base64url").toString());
    expect(keys).toEqual([mcpTokenKey(claims)]);
    expect(keys[0]).toMatch(/^mcptok:[0-9a-f]{64}$/);
    expect(keys[0]).not.toContain(claims.sub);
    // A token without a verified first step never reaches the per-token counter.
    await limited(mcpRequest({ jsonrpc: "2.0", id: 6, method: "tools/list" }, "not-a-token"));
    expect(keys).toHaveLength(1);
  });

  it("audits a token whose user is not the owner as forbidden", async () => {
    const rejected: string[] = [];
    const strict = createMcpRoute({
      auth,
      resource: mcpResourceUrl(env),
      reader: fixtureReader(),
      ideas: memoryIdeaStore({ projects: ["filo"] }),
      isOwner: async () => false,
      tokenRateLimit: async () => ({ ok: true }),
      onRejected: async (reason) => void rejected.push(reason),
    });
    expect((await strict(mcpRequest({ jsonrpc: "2.0", id: 7, method: "tools/list" }, ownerToken))).status).toBe(403);
    expect(rejected).toEqual(["forbidden"]);
  });

  it("refuses a token issued for another resource", async () => {
    const other = createMcpRoute({
      auth,
      resource: `${ORIGIN}/api/other`,
      reader: fixtureReader(),
    ideas: memoryIdeaStore({ projects: ["filo"] }),
      isOwner: async () => true,
    });
    const res = await other(mcpRequest({ jsonrpc: "2.0", id: 4, method: "tools/list" }, ownerToken));
    expect(res.status).toBe(401);
  });
});

describe("audit and session independence", () => {
  it("audits a registration and an accepted consent, with the client kind and nothing else", async () => {
    const start = audits.length;
    await getTokens(ownerCookie);
    expect(audits.slice(start)).toEqual([
      { kind: "oauth_client_registered", detail: "registered" },
      { kind: "oauth_grant", detail: "registered" },
    ]);
  });

  it("keeps Claude's offline_access refresh token working after the session that approved it ends", async () => {
    const owner = await sessionCookie("owner2@example.com");
    const ctx = await auth.$context;
    const tokens = await getTokens(owner.cookie);
    // «Cerrar las demás», the 90-day cap or a new password all end screen sessions like this.
    await ctx.internalAdapter.deleteUserSessions(owner.userId);
    const refresh = await call("/api/auth/oauth2/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: tokens.refresh_token!, client_id: tokens.client_id }),
    });
    expect(refresh.status, await refresh.clone().text()).toBe(200);
  });
});

describe("open client registration", () => {
  const register = (a: Auth, ip = "203.0.113.9") =>
    a.handler(
      new Request(`${ORIGIN}/api/auth/oauth2/register`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": ip },
        body: JSON.stringify({
          client_name: "Test MCP client",
          redirect_uris: [CLAUDE_CALLBACK],
          token_endpoint_auth_method: "none",
          grant_types: ["authorization_code", "refresh_token"],
          response_types: ["code"],
        }),
      }),
    );
  const fresh = (nodeEnv: "test" | "production", overrides: Parameters<typeof buildAuth>[2] = {}) =>
    buildAuth(memoryAdapter(Object.fromEntries(Object.keys(authSchema).map((k) => [k, []]))), { ...env, NODE_ENV: nodeEnv } as NodeJS.ProcessEnv, overrides);

  it("prunes stale registrations before writing a new one, and stops at the daily total", async () => {
    const calls: string[] = [];
    let left = 2;
    const a = fresh("test", {
      pruneClients: async () => calls.push("prune"),
      registrationQuota: async () => (left-- > 0 ? { ok: true } : { ok: false, retryAfterS: 3600 }),
    });
    expect((await register(a)).status).toBeLessThan(300);
    expect((await register(a)).status).toBeLessThan(300);
    expect(calls).toEqual(["prune", "prune"]);
    const refused = await register(a);
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("3600");
    expect(calls).toHaveLength(2);
  });

  it("allows 5 an hour per IP in production", async () => {
    const a = fresh("production");
    for (let i = 0; i < 5; i++) expect((await register(a)).status, `registration ${i + 1}`).toBeLessThan(300);
    expect((await register(a)).status).toBe(429);
  });
});
