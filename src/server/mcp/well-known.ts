import { connection } from "next/server";
import { getAuth } from "@/lib/auth";

/**
 * Discovery documents live outside /api/auth, where Next doesn't route to Better Auth on its
 * own. The mcp() / OAuth provider plugins answer these exact paths in their `onRequest` hook,
 * so each /.well-known route just hands the request to the auth handler:
 *
 * - /.well-known/oauth-protected-resource/api/mcp (RFC 9728, what the 401 points at) and the
 *   root /.well-known/oauth-protected-resource: `resource` = <BETTER_AUTH_URL>/api/mcp,
 *   `authorization_servers` = [<BETTER_AUTH_URL>/api/auth].
 * - /.well-known/oauth-authorization-server/api/auth (RFC 8414 for issuer …/api/auth).
 */
export async function wellKnown(request: Request): Promise<Response> {
  // Per request, never prerendered: the build has no database or secrets.
  await connection();
  return getAuth().handler(request);
}
