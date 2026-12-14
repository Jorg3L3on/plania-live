import "server-only";
import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/db";
import { account } from "@/db/schema";
import { getAuth } from "@/lib/auth";
import { accessFor, parseAllowedGithubId, type Access } from "./access";

export type Viewer = { access: Access; name: string | null };

/**
 * The one place pages ask who is looking. Checks the allowlist on every request (not only
 * at sign-in), so changing `ALLOWED_GITHUB_USER_ID` locks out existing sessions at once.
 */
export const getViewer = cache(async (): Promise<Viewer> => {
  // Read the request first: during prerendering this suspends before anything touches the database.
  const requestHeaders = await headers();
  const current = await getAuth().api.getSession({ headers: requestHeaders });
  if (!current) return { access: "anonymous", name: null };

  const [gh] = await getDb()
    .select({ id: account.accountId })
    .from(account)
    .where(and(eq(account.userId, current.user.id), eq(account.providerId, "github")))
    .limit(1);

  const access = accessFor({ githubId: gh?.id ?? null }, parseAllowedGithubId(process.env.ALLOWED_GITHUB_USER_ID));
  return { access, name: current.user.name };
});

/** For protected pages: no session → /login. Returns "owner" or "denied" (the page shows «No tienes acceso»). */
export async function requireViewer(): Promise<Viewer & { access: "owner" | "denied" }> {
  const viewer = await getViewer();
  if (viewer.access === "anonymous") redirect("/login");
  return viewer as Viewer & { access: "owner" | "denied" };
}
