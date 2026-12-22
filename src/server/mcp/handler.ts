/**
 * The /api/mcp request pipeline, built from injected parts so tests can run it with a
 * memory-backed auth instance and fixture data:
 *
 *   rate limit (per IP) → OAuth access token (requireMcpAuth: signature, issuer, audience =
 *   the MCP URL, expiry) → rate limit (per token subject + client, hashed) → the token's user
 *   is the owner → MCP tools.
 *
 * No cookies and no HMAC secret are read here: only `Authorization: Bearer <access token>`.
 */
import { requireMcpAuth } from "@better-auth/mcp";
import { createMcpHandler } from "mcp-handler";
import { MCP_SCOPE } from "@/lib/auth-config";
import type { Auth } from "@/lib/auth-options";
import { hashedKey, type RateLimitResult } from "@/server/rate-limit";
import type { IdeaStore } from "@/server/ideas";
import { registerIdeaTools, registerReadTools, type McpReader } from "./tools";

export type McpRouteDeps = {
  auth: Auth;
  /** Exactly `mcpResourceUrl()`: the audience every access token must carry. */
  resource: string;
  reader: McpReader;
  /** The ideas inbox: `list_ideas` reads it, `add_idea` writes to it (and nothing else). */
  ideas: IdeaStore;
  /** True only for the owner (`OWNER_EMAIL`), re-checked on every request. */
  isOwner: (userId: string) => Promise<boolean>;
  rateLimit?: (request: Request) => Promise<RateLimitResult>;
  /** Per token, after it verifies: receives `mcpTokenKey(claims)` (a hash; the token itself is never stored). */
  tokenRateLimit?: (key: string) => Promise<RateLimitResult>;
  /** Audit of refused requests that got past the token check. Errors are swallowed. */
  onRejected?: (reason: McpRejection) => Promise<void>;
  now?: () => Date;
};

export type McpRejection = "forbidden" | "token_rate_limited";

/**
 * The per-token counter key: SHA-256 over the subject and the client (`azp`, else `client_id`), so no identifier
 * sits in `rate_limit.key` in clear.
 */
export function mcpTokenKey(claims: { sub?: unknown; azp?: unknown; client_id?: unknown }): string {
  const sub = typeof claims.sub === "string" ? claims.sub : "";
  const client = typeof claims.azp === "string" ? claims.azp : typeof claims.client_id === "string" ? claims.client_id : "";
  return hashedKey("mcptok", sub, client);
}

const INSTRUCTIONS =
  "Plania Light: ventana a Plania (el orquestador local de agentes del dueño), más una bandeja de ideas. " +
  "Los datos son la última foto que Plania local envió; cada respuesta trae `snapshot_at`. " +
  "Si sync_status dice que no está al día, avisa de que los datos pueden estar viejos. " +
  "Desde aquí no se puede aprobar, responder, despertar agentes ni cambiar nada en Plania: «Te toca» lo responde el dueño, en la pantalla de Light o en Plania. " +
  "Lo único que puedes hacer tú es dejar una idea con add_idea; Plania la recoge en su próxima sincronización y list_ideas dice qué pasó con ella.";

function jsonRpcError(status: number, message: string, headers?: HeadersInit) {
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32000, message }, id: null },
    { status, headers: { "cache-control": "no-store", ...headers } },
  );
}

export function createMcpRoute(deps: McpRouteDeps): (request: Request) => Promise<Response> {
  const reject = async (reason: McpRejection) => {
    try {
      await deps.onRejected?.(reason);
    } catch {
      // The audit must not change the answer.
    }
  };

  const mcp = createMcpHandler(
    (server) => {
      registerReadTools(server, deps.reader, deps.now);
      registerIdeaTools(server, deps.reader, deps.ideas, deps.now);
    },
    {
    serverInfo: { name: "plania-light", version: "0.1.0" },
      instructions: INSTRUCTIONS,
    },
  );

  const authed = requireMcpAuth(
    deps.auth,
    async (request, claims) => {
      if (deps.tokenRateLimit) {
        const limited = await deps.tokenRateLimit(mcpTokenKey(claims));
        if (!limited.ok) {
          await reject("token_rate_limited");
          return jsonRpcError(429, "rate_limited", { "retry-after": String(limited.retryAfterS) });
        }
      }
      if (typeof claims.sub !== "string" || !(await deps.isOwner(claims.sub))) {
        await reject("forbidden");
        return jsonRpcError(403, "forbidden");
      }
      return mcp(request);
    },
    // Hint for clients: the read scope, plus offline_access so Claude gets a refresh token.
    { resource: deps.resource, challengeScopes: [MCP_SCOPE, "offline_access"] },
  );

  return async (request) => {
    if (deps.rateLimit) {
      // Before verifying anything, so a flood costs one upsert per request.
      const limited = await deps.rateLimit(request);
      if (!limited.ok) return jsonRpcError(429, "rate_limited", { "retry-after": String(limited.retryAfterS) });
    }
    return authed(request);
  };
}
