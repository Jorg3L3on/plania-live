import "server-only";
import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { headers } from "next/headers";
import { getAuth } from "@/lib/auth";

export type ConsentRequest = { clientId: string; clientName: string | null; scopes: string[] };

/**
 * Reads the consent request Better Auth signed into the /consent URL. Returns null when the
 * signature is missing, altered or expired, or the client is unknown, so the page never shows
 * a request it didn't issue.
 */
export async function readConsentRequest(searchParams: Record<string, string | string[] | undefined>): Promise<ConsentRequest | null> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    for (const v of Array.isArray(value) ? value : value === undefined ? [] : [value]) params.append(key, v);
  }
  const signed = new Set(["sig", "ba_param", ...params.getAll("ba_param")]);
  const query = new URLSearchParams([...params].filter(([key]) => signed.has(key)));
  if (!query.get("sig")) return null;

  const auth = getAuth();
  const { secret } = await auth.$context;
  if (!(await verifyOAuthQueryParams(query.toString(), secret))) return null;

  const clientId = query.get("client_id");
  if (!clientId) return null;
  try {
    const client = (await auth.api.getOAuthClientPublic({ query: { client_id: clientId }, headers: await headers() })) as {
      client_name?: string;
    };
    return { clientId, clientName: client.client_name ?? null, scopes: (query.get("scope") ?? "").split(" ").filter(Boolean) };
  } catch {
    return null;
  }
}
