import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getAuth } from "@/lib/auth";
import { accessFor, isSessionOverAge, parseOwnerEmail, type Access } from "./access";

/**
 * Who is looking. `userId` and `sessionId` are for Salud («esta sesión») and the security actions; the session
 * token itself never leaves the server.
 */
export type Viewer = { access: Access; name: string | null; userId: string | null; sessionId: string | null };

const ANONYMOUS: Viewer = { access: "anonymous", name: null, userId: null, sessionId: null };

/**
 * The one place pages ask who is looking. Checks the allowlist on every request (not only
 * at sign-in), so changing `OWNER_EMAIL` locks out existing sessions at once.
 *
 * The session may come from Better Auth's signed 5-minute cookie cache, so a session revoked elsewhere can still
 * pass here for up to 5 minutes. A session older than 90 days (from sign-in) is treated as anonymous and deleted,
 * however recently it was renewed.
 */
export const getViewer = cache(async (): Promise<Viewer> => {
  // Read the request first: during prerendering this suspends before anything touches the database.
  const requestHeaders = await headers();
  const auth = getAuth();
  const current = await auth.api.getSession({ headers: requestHeaders });
  if (!current) return ANONYMOUS;

  if (isSessionOverAge(current.session.createdAt)) {
    const ctx = await auth.$context;
    await ctx.internalAdapter.deleteSession(current.session.token).catch(() => undefined);
    return ANONYMOUS;
  }

  const access = accessFor({ email: current.user.email }, parseOwnerEmail(process.env.OWNER_EMAIL));
  return { access, name: current.user.name, userId: current.user.id, sessionId: current.session.id };
});

/** For protected pages: no session → /login. Returns "owner" or "denied" (the page shows «No tienes acceso»). */
export async function requireViewer(): Promise<Viewer & { access: "owner" | "denied" }> {
  const viewer = await getViewer();
  if (viewer.access === "anonymous") redirect("/login");
  return viewer as Viewer & { access: "owner" | "denied" };
}
