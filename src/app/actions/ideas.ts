"use server";

import { updateTag } from "next/cache";
import { getDb } from "@/db";
import { recordAudit } from "@/server/audit";
import { IDEAS_TAG } from "@/server/cache-tags";
import { ADD_IDEA_MESSAGES, addIdea, deleteIdea } from "@/server/ideas";
import { dbIdeaStore } from "@/server/ideas-db";
import { getViewer } from "@/server/viewer";

export type LeaveIdeaState =
  | { status: "idle" }
  | { status: "ok"; id: string; project: string; message: string }
  | { status: "error"; message: string; text: string; project: string };

/**
 * «Dejar idea» on the screen. Server actions are reachable by direct POST, so the owner
 * (`OWNER_EMAIL`) is checked again here, not only by the page that shows the form.
 */
export async function leaveIdeaAction(_prev: LeaveIdeaState, form: FormData): Promise<LeaveIdeaState> {
  const viewer = await getViewer();
  const text = String(form.get("text") ?? "");
  const project = String(form.get("project") ?? "");
  if (viewer.access !== "owner") return { status: "error", message: "No tienes acceso.", text, project };

  let result;
  try {
    result = await addIdea(dbIdeaStore(getDb()), { project, text, source: "screen" });
  } catch {
    // Keep what was typed so it isn't lost; the database error itself never reaches the page.
    return { status: "error", message: "No se pudo guardar la idea. Vuelve a intentarlo en un momento.", text, project };
  }
  if (!result.ok) return { status: "error", message: ADD_IDEA_MESSAGES[result.error], text, project };

  await recordAudit(getDb(), "idea_added", "screen");
  // The cached «Mis ideas», quota and pulse are read again by this same response.
  updateTag(IDEAS_TAG);
  return { status: "ok", id: result.idea.id, project, message: "Idea dejada. Plania la recogerá en su próxima sincronización." };
}

export type DeleteIdeaState = { status: "idle" } | { status: "ok" } | { status: "error"; message: string };

/** Takes back an idea Plania hasn't picked up yet; once delivered it stays. Also what «Deshacer» calls. */
export async function deleteIdeaAction(_prev: DeleteIdeaState, form: FormData): Promise<DeleteIdeaState> {
  const viewer = await getViewer();
  if (viewer.access !== "owner") return { status: "error", message: "No tienes acceso." };

  let result;
  try {
    result = await deleteIdea(dbIdeaStore(getDb()), form.get("id"));
  } catch {
    return { status: "error", message: "No se pudo borrar. Vuelve a intentarlo en un momento." };
  }
  updateTag(IDEAS_TAG);
  if (!result.ok) return { status: "error", message: "Plania ya la recogió: no se puede borrar." };
  await recordAudit(getDb(), "idea_deleted", "screen");
  return { status: "ok" };
}
