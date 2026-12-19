"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { getDb } from "@/db";
import { getAuth } from "@/lib/auth";
import { recordAudit } from "@/server/audit";
import { countOtherSessions, revokeClient } from "@/server/security";
import { getViewer } from "@/server/viewer";

export type SecurityActionResult = { status: "ok" } | { status: "error"; message: string };

const NO_ACCESS: SecurityActionResult = { status: "error", message: "No tienes acceso." };

/**
 * «Cerrar las demás» in Salud: ends every session of the owner except this one (through Better Auth, so tokens
 * bound to those sessions are cleaned up too; Claude's `offline_access` refresh tokens are not tied to a session
 * and keep working). A device that holds the 5-minute cookie cache may stay in for up to 5 more minutes.
 */
export async function signOutOthersAction(): Promise<SecurityActionResult> {
  const viewer = await getViewer();
  if (viewer.access !== "owner" || !viewer.userId || !viewer.sessionId) return NO_ACCESS;

  const db = getDb();
  try {
    const others = await countOtherSessions(db, viewer.userId, viewer.sessionId);
    await getAuth().api.revokeOtherSessions({ headers: await headers() });
    await recordAudit(db, "sessions_revoked", String(others));
  } catch {
    return { status: "error", message: "No se pudieron cerrar las otras sesiones. Vuelve a intentarlo en un momento." };
  }
  refresh();
  return { status: "ok" };
}

/**
 * «Revocar» a connected Claude client: its consent and tokens go (and a registered client's row). It has to be
 * approved again on /consent to come back.
 */
export async function revokeClientAction(form: FormData): Promise<SecurityActionResult> {
  const viewer = await getViewer();
  if (viewer.access !== "owner") return NO_ACCESS;

  const clientId = form.get("clientId");
  if (typeof clientId !== "string" || !clientId || clientId.length > 2048) {
    return { status: "error", message: "Falta el cliente." };
  }
  const db = getDb();
  let kind;
  try {
    kind = await revokeClient(db, clientId);
  } catch {
    return { status: "error", message: "No se pudo revocar. Vuelve a intentarlo en un momento." };
  }
  if (!kind) return { status: "error", message: "Ese cliente ya no existe." };
  await recordAudit(db, "oauth_client_revoked", kind);
  refresh();
  return { status: "ok" };
}
