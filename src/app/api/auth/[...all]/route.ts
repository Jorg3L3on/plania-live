import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth";
import { withClearSiteData } from "@/server/security";

// Better Auth's own routes (email sign-in, passkeys, two-factor, session, sign-out, OAuth for /api/mcp). Separate
// from /api/sync, which never reads cookies. A successful sign-out also tells the browser to drop Light's cache
// and storage.
export const { GET, POST } = toNextJsHandler(async (request: Request) =>
  withClearSiteData(await getAuth().handler(request), request),
);
