/**
 * The /api/mcp request pipeline, built from injected parts so tests can run it with a
 * memory-backed auth instance and fixture data:
 *
 *   rate limit (per IP) → OAuth access token (requireMcpAuth: signature, issuer, audience =
 *   the MCP URL, expiry) → the token's user is the allowed GitHub account → MCP tools.
 *
 * No cookies and no HMAC secret are read here: only `Authorization: Bearer <access token>`.
 */
import { requireMcpAuth } from "@better-auth/mcp";
import { createMcpHandler } from "mcp-handler";
import { MCP_SCOPE } from "@/lib/auth-config";
import type { Auth } from "@/lib/auth-options";
import type { RateLimitResult } from "@/server/rate-limit";
import type { IdeaStore } from "@/server/ideas";
import { registerIdeaTools, registerReadTools, type McpReader } from "./tools";

export type McpRouteDeps = {
  auth: Auth;
  /** Exactly `mcpResourceUrl()`: the audience every access token must carry. */
  resource: string;
  reader: McpReader;
  /** The ideas inbox: `list_ideas` reads it, `add_idea` writes to it (and nothing else). */
  ideas: IdeaStore;
  /** True only for the user behind `ALLOWED_GITHUB_USER_ID`, re-checked on every request. */
  isOwner: (userId: string) => Promise<boolean>;
  rateLimit?: (request: Request) => Promise<RateLimitResult>;
  now?: () => Date;
};

const INSTRUCTIONS =
  "Plania Light: ventana de solo lectura a Plania (el orquestador local de agentes del dueño), más una bandeja de ideas. " +
  "Los datos son la última foto que Plania local envió; cada respuesta trae `snapshot_at`. " +
  "Si sync_status dice que no está al día, avisa de que los datos pueden estar viejos. " +
  "Desde aquí no se puede aprobar, responder, despertar agentes ni cambiar nada en Plania: «Te toca» se responde en Plania. " +
  "Lo único que se puede hacer es dejar una idea con add_idea; Plania la recoge en su próxima sincronización y list_ideas dice qué pasó con ella.";

function jsonRpcError(status: number, message: string, headers?: HeadersInit) {
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32000, message }, id: null },
    { status, headers: { "cache-control": "no-store", ...headers } },
  );
}

export function createMcpRoute(deps: McpRouteDeps): (request: Request) => Promise<Response> {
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
      if (typeof claims.sub !== "string" || !(await deps.isOwner(claims.sub))) {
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
