import { oauthProviderOpenIdConfigMetadata } from "@better-auth/oauth-provider";
import { connection } from "next/server";
import { getAuth } from "@/lib/auth";

/** OIDC discovery at the path-inserted location some MCP clients try after RFC 8414. */
export async function GET(request: Request) {
  await connection();
  return oauthProviderOpenIdConfigMetadata(getAuth())(request);
}
