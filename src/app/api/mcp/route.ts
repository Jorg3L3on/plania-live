import { revalidateTag } from "next/cache";
import { getDb } from "@/db";
import { mcpResourceUrl } from "@/lib/auth-config";
import { getAuth } from "@/lib/auth";
import { recordAudit } from "@/server/audit";
import { IDEAS_TAG } from "@/server/cache-tags";
import type { IdeaStore } from "@/server/ideas";
import { dbIdeaStore } from "@/server/ideas-db";
import { createMcpRoute } from "@/server/mcp/handler";
import { isOwnerUser } from "@/server/mcp/owner";
import { clientIp, hitRateLimit, MCP_RATE_LIMIT, MCP_TOKEN_RATE_LIMIT } from "@/server/rate-limit";
import { getHomeData, getProjectPage, getRecentActivity, getSyncState } from "@/server/screen-data";

let handler: ((request: Request) => Promise<Response>) | undefined;

/**
 * The ideas inbox as `add_idea` sees it: a stored idea expires the screen's cached ideas and leaves an audit row
 * (`idea_added`, detail `mcp`). Neither may fail the tool call once the idea is stored.
 */
function auditedIdeaStore(): IdeaStore {
  const store = dbIdeaStore(getDb());
  return {
    ...store,
    async insert(idea) {
      const row = await store.insert(idea);
      try {
        // Route Handler: `updateTag` is Server-Action only, so `revalidateTag` with `{ expire: 0 }`.
        revalidateTag(IDEAS_TAG, { expire: 0 });
      } catch {
        // The idea is stored; the screen catches up on its next read.
      }
      await recordAudit(getDb(), "idea_added", "mcp");
      return row;
    },
  };
}

/** Built on first request: `next build` has no database or secrets. */
function getHandler() {
  handler ??= createMcpRoute({
    auth: getAuth(),
    resource: mcpResourceUrl(),
    reader: { state: getSyncState, home: getHomeData, project: getProjectPage, activity: getRecentActivity },
    ideas: auditedIdeaStore(),
    isOwner: isOwnerUser,
    rateLimit: (request) => hitRateLimit(getDb(), `mcp:${clientIp(request)}`, MCP_RATE_LIMIT),
    tokenRateLimit: (key) => hitRateLimit(getDb(), key, MCP_TOKEN_RATE_LIMIT),
    onRejected: (reason) => recordAudit(getDb(), "mcp_rejected", reason),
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
