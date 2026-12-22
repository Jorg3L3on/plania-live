/**
 * Light's audit log: a ring of the latest 500 rows about its own doors (sign-ins, OAuth grants, ideas by source,
 * refused syncs). It never stores a value from a request: `detail` is built only from the fixed words below, a
 * reason code, a field path or a source name. Shown on Salud.
 */
import { desc, lt, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { auditLog } from "@/db/schema";

export const AUDIT_MAX = 500;
const DETAIL_MAX = 200;

export const AUDIT_KINDS = [
  "sign_in",
  "sign_in_failed",
  "sign_in_locked",
  "sign_out",
  "sessions_revoked",
  "passkey_added",
  "passkey_removed",
  "two_factor_on",
  "two_factor_off",
  "oauth_grant",
  "oauth_client_registered",
  "oauth_client_revoked",
  "idea_added",
  "idea_deleted",
  "sync_rejected",
  "sync_schema_mismatch",
  "mcp_rejected",
  "push_on",
  "push_off",
  "answer_sent",
  "answer_withdrawn",
  "answer_unconfirmed",
  "comment_sent",
] as const;
export type AuditKind = (typeof AUDIT_KINDS)[number];

export type AuditRow = typeof auditLog.$inferSelect;

/** What Salud says for each kind. */
export const AUDIT_LABELS: Record<AuditKind, string> = {
  sign_in: "Entrada",
  sign_in_failed: "Entrada fallida",
  sign_in_locked: "Entrada bloqueada por intentos",
  sign_out: "Salida",
  sessions_revoked: "Otras sesiones cerradas",
  passkey_added: "Passkey añadida",
  passkey_removed: "Passkey quitada",
  two_factor_on: "Código de un solo uso activado",
  two_factor_off: "Código de un solo uso desactivado",
  oauth_grant: "Permiso dado a un cliente",
  oauth_client_registered: "Cliente registrado",
  oauth_client_revoked: "Cliente revocado",
  idea_added: "Idea dejada",
  idea_deleted: "Idea borrada",
  sync_rejected: "Sync rechazado",
  sync_schema_mismatch: "Sync con otra versión del contrato",
  mcp_rejected: "MCP rechazado",
  push_on: "Avisos activados",
  push_off: "Avisos desactivados",
  answer_sent: "Respuesta enviada",
  answer_withdrawn: "Respuesta retirada",
  answer_unconfirmed: "Respuesta sin confirmar: falló la passkey",
  comment_sent: "Comentario enviado",
};

/** Only letters, digits and a few separators survive, so a detail can carry a code or a path but not free text. */
export function safeDetail(detail: string | null | undefined): string | null {
  if (!detail) return null;
  const clean = detail.replace(/[^\p{L}\p{N} ._:,\-/[\]#]/gu, "").trim().slice(0, DETAIL_MAX);
  return clean || null;
}

/** The insert, as a query, so callers can put it in a batch. */
export function auditInsert(db: Db, kind: AuditKind, detail?: string | null, at = new Date()) {
  return db.insert(auditLog).values({ kind, detail: safeDetail(detail), at });
}

/** Keeps the ring at `AUDIT_MAX` rows. */
export function auditPrune(db: Db) {
  return db
    .delete(auditLog)
    .where(lt(auditLog.id, sql`(select coalesce(max(${auditLog.id}), 0) - ${AUDIT_MAX} + 1 from ${auditLog})`));
}

/**
 * Writes one row and trims the ring. Never throws: the audit log must not break the door it watches.
 */
export async function recordAudit(db: Db, kind: AuditKind, detail?: string | null, at = new Date()): Promise<void> {
  try {
    await auditInsert(db, kind, detail, at);
    await auditPrune(db);
  } catch {
    // Dropped on purpose.
  }
}

/** Newest first. */
export async function getAudit(db: Db, limit = 30): Promise<AuditRow[]> {
  return db.select().from(auditLog).orderBy(desc(auditLog.id)).limit(Math.min(Math.max(1, limit), AUDIT_MAX));
}
