/**
 * The words and shapes of an answer, shared by the screens and the server. Pure: the client bundles it, so it imports
 * only types from the contract.
 */
import type { ANSWER_REFUSALS, Card, CardAction } from "@/contract/light-contract";

/** Same number as the contract's ANSWER_TEXT_MAX (tested). */
export const ANSWER_MAX = 2000;

/** What the owner sends. A card's answer names the version of the card that was on the screen. */
export type AnswerInput =
  | { action: "approve"; project: string; card: string; rev: string }
  | { action: "changes" | "reply"; project: string; card: string; rev: string; text: string }
  | { action: "choose"; project: string; card: string; rev: string; option: number }
  | { action: "comment"; project: string; key: string; text: string };

export type AnswerStatus = "pending" | "delivered" | "applied" | "refused";
export type AnswerReason = (typeof ANSWER_REFUSALS)[number];

/** The ones that decide something ask for the passkey; changes and comments approve nothing. */
export const needsPasskey = (action: AnswerInput["action"]): boolean => action === "approve" || action === "choose" || action === "reply";

/** What approving does, said before confirming. */
export const EFFECT_WORDS: Record<NonNullable<Card["effect"]>, { button: string; ask: string; what: string }> = {
  test_copy: { button: "Se ve bien", ask: "¿Se ve bien?", what: "Entra a la copia de prueba." },
  accept: { button: "Se ve bien", ask: "¿Se ve bien?", what: "Queda aceptada y el equipo sigue con lo que viene." },
  start: { button: "Sí, empiecen", ask: "¿Que empiecen?", what: "El equipo empieza a construir este plan." },
};

export const SENT_WORDS: Record<CardAction | "comment", string> = {
  approve: "Se ve bien",
  changes: "Pediste cambios",
  choose: "Elegiste",
  reply: "Respondiste",
  comment: "Comentaste",
};

export const STATUS_WORDS: Record<AnswerStatus, string> = {
  pending: "Guardada, esperando a tu Mac",
  delivered: "Plania la recogió",
  applied: "Aplicada",
  refused: "No se aplicó",
};

export const REASON_WORDS: Record<AnswerReason, string> = {
  gone: "Eso ya no espera nada en Plania.",
  late: "Ya tenía respuesta cuando llegó la tuya.",
  changed: "Llegó una versión más nueva después de la que viste.",
  held: "Sus pruebas todavía no terminan: prueba de nuevo en un rato.",
  not_allowed: "Eso se responde en Plania, en tu Mac.",
  failed: "Plania lo intentó y no pudo. Míralo en tu Mac.",
};

export const reasonWord = (reason: string | null): string => REASON_WORDS[(reason ?? "failed") as AnswerReason] ?? REASON_WORDS.failed;

/** An answer as the screens get it (dates as ISO text). */
export type AnswerView = {
  id: string;
  project: string;
  action: AnswerInput["action"];
  card: string | null;
  rev: string | null;
  key: string | null;
  title: string;
  option: number | null;
  text: string | null;
  status: AnswerStatus;
  reason: string | null;
  createdAt: string;
  updatedAt: string;
};

/** The answer that stands for this version of a card: Plania has it or is about to. A refused one does not stand. */
export const standing = (answers: AnswerView[], card: { id: string; rev: string } | null): AnswerView | null =>
  (card && answers.find((a) => a.card === card.id && a.rev === card.rev && a.status !== "refused")) || null;

/** What waits, with what the owner already answered at the end: the first one is always something left to do. */
export function unansweredFirst<T extends { card: { id: string; rev: string } | null }>(items: T[], answers: AnswerView[]): T[] {
  const done = (w: T) => !!standing(answers, w.card);
  return [...items.filter((w) => !done(w)), ...items.filter(done)];
}

/** The page of something that waits: its card when Plania sent one, else its place on the project's page. */
export const waitingHref = (slug: string, card: { id: string } | null): string => (card ? `/p/${slug}/r/${card.id}` : `/p/${slug}#te-toca`);
export const taskHref = (slug: string, key: string): string => `/p/${slug}/t/${key}`;
