import { getDb } from "@/db";
import { mcpResourceUrl } from "@/lib/auth-config";
import { getAuth } from "@/lib/auth";
import { dbIdeaStore } from "@/server/ideas-db";
import { createMcpRoute } from "@/server/mcp/handler";
import { isOwnerUser } from "@/server/mcp/owner";
import { clientIp, hitRateLimit, MCP_RATE_LIMIT } from "@/server/rate-limit";
import { getHomeData, getProjectPage, getRecentActivity, getSyncState } from "@/server/screen-data";

let handler: ((request: Request) => Promise<Response>) | undefined;

/** Built on first request: `next build` has no database or secrets. */
function getHandler() {
  handler ??= createMcpRoute({
    auth: getAuth(),
    resource: mcpResourceUrl(),
    reader: { state: getSyncState, home: getHomeData, project: getProjectPage, activity: getRecentActivity },
    ideas: dbIdeaStore(getDb()),
    isOwner: isOwnerUser,
    rateLimit: (request) => hitRateLimit(getDb(), `mcp:${clientIp(request)}`, MCP_RATE_LIMIT),
  });
  return handler;
}

/**
 * Claude's door. OAuth access tokens only (audience = this URL); no cookies, no HMAC.
 * Stateless MCP over HTTP POST; GET/DELETE get 405 from Next.
 */
export async function POST(request: Request) {
  return getHandler()(request);
}
