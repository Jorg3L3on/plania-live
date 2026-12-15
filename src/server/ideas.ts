/**
 * The ideas inbox: the only thing Light writes on the owner's behalf. The screen and the MCP
 * server create ideas (status `pending`); only /api/sync moves them on, as Plania reports what
 * it did. Storage comes in through `IdeaStore` (Neon in `ideas-db.ts`, memory in tests).
 */
import type { ideas } from "@/db/schema";
import type { RateLimitResult } from "./rate-limit";

export type IdeaRow = typeof ideas.$inferSelect;
export type IdeaSource = IdeaRow["source"];
export type IdeaStatus = IdeaRow["status"];

export const IDEA_TEXT_MAX = 2000;
/** Across screen and MCP together. */
export const IDEAS_PER_DAY = 20;
export const IDEAS_DAY_MS = 86_400_000;
export const IDEAS_LIST_DEFAULT = 50;
export const IDEAS_LIST_MAX = 200;

export type IdeaQuery = { project?: string; limit: number };

export type IdeaStore = {
  projectExists(slug: string): Promise<boolean>;
  /** Counts one more idea against the daily limit and says whether it fits. */
  hitDailyLimit(now: Date): Promise<RateLimitResult>;
  insert(idea: { projectSlug: string; text: string; source: IdeaSource }): Promise<IdeaRow>;
  /** Newest first. */
  list(q: IdeaQuery): Promise<IdeaRow[]>;
  /** Deletes the idea only while it is still `pending`; false otherwise (or if it doesn't exist). */
  deletePending(id: string): Promise<boolean>;
};

export type IdeaTextResult = { ok: true; text: string } | { ok: false; error: "empty" | "too_long" };

/** Trimmed; empty rejected; at most 2,000 characters (counted after trimming, as stored). */
export function normalizeIdeaText(raw: unknown): IdeaTextResult {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) return { ok: false, error: "empty" };
  if (text.length > IDEA_TEXT_MAX) return { ok: false, error: "too_long" };
  return { ok: true, text };
}

export type AddIdeaError = "empty" | "too_long" | "unknown_project" | "daily_limit";
export type AddIdeaResult = { ok: true; idea: IdeaRow } | { ok: false; error: AddIdeaError; retryAfterS?: number };

export const ADD_IDEA_MESSAGES: Record<AddIdeaError, string> = {
  empty: "Escribe la idea antes de dejarla.",
  too_long: `La idea pasa de ${IDEA_TEXT_MAX.toLocaleString("es")} caracteres.`,
  unknown_project: "Ese proyecto no está en la última foto de Plania.",
  daily_limit: `Ya dejaste ${IDEAS_PER_DAY} ideas hoy: es el máximo por día. Vuelve a intentarlo mañana.`,
};

const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;

/** Checks run cheapest first; the daily counter only moves for an idea that would be stored. */
export async function addIdea(
  store: IdeaStore,
  input: { project: unknown; text: unknown; source: IdeaSource },
  now = new Date(),
): Promise<AddIdeaResult> {
  const text = normalizeIdeaText(input.text);
  if (!text.ok) return text;
  const project = typeof input.project === "string" ? input.project : "";
  if (!SLUG.test(project) || !(await store.projectExists(project))) return { ok: false, error: "unknown_project" };
  const limit = await store.hitDailyLimit(now);
  if (!limit.ok) return { ok: false, error: "daily_limit", retryAfterS: limit.retryAfterS };
  const idea = await store.insert({ projectSlug: project, text: text.text, source: input.source });
  return { ok: true, idea };
}

export type DeleteIdeaResult = { ok: true } | { ok: false; error: "not_deletable" };

/** Only an idea Plania hasn't picked up yet can be taken back. */
export async function deleteIdea(store: IdeaStore, id: unknown): Promise<DeleteIdeaResult> {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: "not_deletable" };
  return (await store.deletePending(id)) ? { ok: true } : { ok: false, error: "not_deletable" };
}

export const canDelete = (idea: Pick<IdeaRow, "status">) => idea.status === "pending";

/** How the screen says where an idea is. */
export function ideaStateLabel(idea: Pick<IdeaRow, "status" | "planiaKey">): string {
  switch (idea.status) {
    case "pending":
    case "delivered":
      return "esperando tu toque";
    case "accepted":
      return idea.planiaKey ? `en Plania como ${idea.planiaKey}` : "en Plania";
    case "discarded":
      return "descartada";
  }
}

// ---------------------------------------------------------------------------
// What /api/sync may do to an idea (shared by the SQL in apply-snapshot.ts and the tests)
// ---------------------------------------------------------------------------

export const STATUS_FOR_UPDATE = { received: "delivered", accepted: "accepted", discarded: "discarded" } as const;
export type IdeaUpdateStatus = keyof typeof STATUS_FOR_UPDATE;

/** States an update may move an idea out of: never backwards (e.g. a late `received` after `accepted`). */
export const UPDATE_ALLOWED_FROM: Record<IdeaUpdateStatus, IdeaStatus[]> = {
  received: ["pending"],
  accepted: ["pending", "delivered"],
  discarded: ["pending", "delivered"],
};
