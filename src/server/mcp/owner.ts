import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { user } from "@/db/schema";
import { accessFor, parseOwnerEmail } from "@/server/access";

/**
 * Same rule as the screen (`src/server/viewer.ts`): the token's user must be the owner
 * (`OWNER_EMAIL`), checked on every request so changing it cuts off existing tokens at once.
 */
export async function isOwnerUser(userId: string): Promise<boolean> {
  const [row] = await getDb().select({ email: user.email }).from(user).where(eq(user.id, userId)).limit(1);
  return accessFor(row ? { email: row.email } : null, parseOwnerEmail(process.env.OWNER_EMAIL)) === "owner";
}
