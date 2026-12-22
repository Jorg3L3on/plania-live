"use server";

import type { AuthenticationResponseJSON, PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/server";
import { updateTag } from "next/cache";
import { getDb } from "@/db";
import { lightOrigin, passkeyRpId } from "@/lib/auth-config";
import type { AnswerInput } from "@/lib/answers";
import { ANSWER_MESSAGES, confirmAnswer, sendAnswer, withdrawAnswer, type AnswerError, type AnswerRow } from "@/server/answers";
import { recordAudit } from "@/server/audit";
import { ANSWERS_TAG } from "@/server/cache-tags";
import { getViewer } from "@/server/viewer";

export type AnswerResult =
  | { status: "sent"; id: string }
  | { status: "confirm"; id: string; options: PublicKeyCredentialRequestOptionsJSON }
  | { status: "error"; error: AnswerError | "no_access" | "unavailable"; message: string };

const NO_ACCESS: AnswerResult = { status: "error", error: "no_access", message: "No tienes acceso." };
const UNAVAILABLE: AnswerResult = { status: "error", error: "unavailable", message: "No se pudo guardar. Vuelve a intentarlo en un momento." };
const failed = (error: AnswerError): AnswerResult => ({ status: "error", error, message: ANSWER_MESSAGES[error] });

async function sent(answer: AnswerRow): Promise<AnswerResult> {
  await recordAudit(getDb(), answer.action === "comment" ? "comment_sent" : "answer_sent", answer.action);
  updateTag(ANSWERS_TAG);
  return { status: "sent", id: answer.id };
}

/** An answer or a comment. What decides something comes back as a passkey request: nothing is stored until then. */
export async function sendAnswerAction(input: AnswerInput): Promise<AnswerResult> {
  const viewer = await getViewer();
  if (viewer.access !== "owner" || !viewer.userId) return NO_ACCESS;
  try {
    const out = await sendAnswer(getDb(), input, { userId: viewer.userId, rpId: passkeyRpId() });
    if (!out.ok) return failed(out.error);
    if ("confirm" in out) return { status: "confirm", ...out.confirm };
    return await sent(out.answer);
  } catch {
    return UNAVAILABLE;
  }
}

/** The passkey's signature over the answer `sendAnswerAction` kept. */
export async function confirmAnswerAction(id: string, response: AuthenticationResponseJSON): Promise<AnswerResult> {
  const viewer = await getViewer();
  if (viewer.access !== "owner" || !viewer.userId) return NO_ACCESS;
  try {
    const out = await confirmAnswer(getDb(), { id, response }, { userId: viewer.userId, rpId: passkeyRpId(), origin: lightOrigin() });
    if (out.ok) return await sent(out.answer);
    if (out.error === "not_confirmed") await recordAudit(getDb(), "answer_unconfirmed");
    return failed(out.error);
  } catch {
    return UNAVAILABLE;
  }
}

/** «Retirar mi respuesta»: only while Plania has not picked it up. */
export async function withdrawAnswerAction(id: string): Promise<{ status: "ok" } | { status: "error"; message: string }> {
  const viewer = await getViewer();
  if (viewer.access !== "owner") return { status: "error", message: "No tienes acceso." };
  let row: AnswerRow | null;
  try {
    row = await withdrawAnswer(getDb(), id);
  } catch {
    return { status: "error", message: "No se pudo retirar. Vuelve a intentarlo en un momento." };
  }
  updateTag(ANSWERS_TAG);
  if (!row) return { status: "error", message: "Plania ya la recogió: no se puede retirar." };
  await recordAudit(getDb(), "answer_withdrawn", row.action);
  return { status: "ok" };
}
