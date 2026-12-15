import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { account } from "@/db/schema";
import { accessFor, parseAllowedGithubId } from "@/server/access";

/**
 * Same rule as the screen (`src/server/viewer.ts`): the token's user must be linked to the
 * one allowed GitHub id, checked on every request so changing `ALLOWED_GITHUB_USER_ID`
 * cuts off existing tokens at once.
 */
export async function isOwnerUser(userId: string): Promise<boolean> {
  const [gh] = await getDb()
    .select({ id: account.accountId })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "github")))
    .limit(1);
  return accessFor({ githubId: gh?.id ?? null }, parseAllowedGithubId(process.env.ALLOWED_GITHUB_USER_ID)) === "owner";
}
