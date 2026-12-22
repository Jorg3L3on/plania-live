/**
 * What the owner answers from Light: approve, ask for changes, choose, reply, or comment on a task. Light decides
 * nothing: it keeps the answer (`answers`, status `pending`) and /api/sync hands it to Plania, which applies it or says
 * why not. An answer that decides something is stored only after the owner's passkey confirms it.
 */
import { generateAuthenticationOptions, verifyAuthenticationResponse, type AuthenticationResponseJSON, type PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/server";
import { and, desc, eq, isNull, lt } from "drizzle-orm";
import { z } from "zod";
import { ANSWER_TEXT_MAX, planiaKey, projectSchema, type Card, type PendingAnswer, type ProjectData } from "@/contract/light-contract";
import type { Db } from "@/db";
import { answerChallenge, answers, cardPhoto, passkey, projects } from "@/db/schema";
import { needsPasskey, type AnswerInput, type AnswerStatus, type AnswerView } from "@/lib/answers";
import { taskTitle } from "@/lib/insight";
import { hitRateLimit } from "./rate-limit";

export type AnswerRow = typeof answers.$inferSelect;

/** Answers and comments together: a stolen session cannot flood Plania. */
export const ANSWERS_PER_DAY = 100;
export const ANSWERS_DAILY_KEY = "answers:day";
const DAY_MS = 86_400_000;
export const ANSWER_KEEP_MS = 90 * DAY_MS;
export const CHALLENGE_MS = 5 * 60_000;

const text = z.string().trim().min(1).max(ANSWER_TEXT_MAX);
const project = projectSchema.shape.slug;
const onCard = { project, card: z.uuid(), rev: z.uuid() };
export const answerInputSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), ...onCard }).strict(),
  z.object({ action: z.literal("changes"), ...onCard, text }).strict(),
  z.object({ action: z.literal("reply"), ...onCard, text }).strict(),
  z.object({ action: z.literal("choose"), ...onCard, option: z.number().int().positive() }).strict(),
  z.object({ action: z.literal("comment"), project, key: planiaKey, text }).strict(),
]) satisfies z.ZodType<AnswerInput>;

export type AnswerError = "invalid" | "gone" | "changed" | "not_allowed" | "already" | "daily_limit" | "no_passkey" | "expired" | "not_confirmed";

export const ANSWER_MESSAGES: Record<AnswerError, string> = {
  invalid: `Escribe tu respuesta, de hasta ${ANSWER_TEXT_MAX.toLocaleString("es")} caracteres.`,
  gone: "Eso ya no espera en la última foto de Plania.",
  changed: "Ya hay una versión más nueva. Mírala antes de responder.",
  not_allowed: "Eso no se puede responder desde aquí ahora.",
  already: "Ya respondiste esto.",
  daily_limit: `Ya enviaste ${ANSWERS_PER_DAY} respuestas hoy: es el máximo por día.`,
  no_passkey: "Para aprobar desde aquí necesitas una passkey. Añádela en Salud.",
  expired: "Pasó demasiado tiempo. Vuelve a confirmar.",
  not_confirmed: "No se pudo confirmar con tu passkey. No se envió nada.",
};

type Fail = { ok: false; error: AnswerError };
const no = (error: AnswerError): Fail => ({ ok: false, error });

/** The thing an answer is about, as the stored snapshot has it now. */
async function target(db: Db, input: AnswerInput): Promise<{ ok: true; title: string; key: string | null; chosen?: string } | Fail> {
  const [row] = await db.select({ data: projects.data }).from(projects).where(eq(projects.slug, input.project)).limit(1);
  if (!row) return no("gone");
  if (input.action === "comment") {
    const title = taskTitle(row.data, input.key);
    return title ? { ok: true, title, key: input.key } : no("gone");
  }
  const item = (row.data as ProjectData).te_toca.items.find((t) => t.card?.id === input.card);
  const card: Card | null | undefined = item?.card;
  if (!item || !card) return no("gone");
  if (card.rev !== input.rev) return no("changed");
  if (!card.actions.includes(input.action)) return no("not_allowed");
  const option = input.action === "choose" ? card.options.find((o) => o.n === input.option) : undefined;
  if (input.action === "choose" && !option) return no("invalid");
  return { ok: true, title: item.about ?? item.title, key: item.key ?? null, chosen: option?.label };
}

async function store(db: Db, input: AnswerInput, now: Date): Promise<{ ok: true; answer: AnswerRow } | Fail> {
  const at = await target(db, input);
  if (!at.ok) return at;
  if (!(await hitRateLimit(db, ANSWERS_DAILY_KEY, { limit: ANSWERS_PER_DAY, windowMs: DAY_MS }, now.getTime())).ok) return no("daily_limit");
  const [row] = await db
    .insert(answers)
    .values({
      projectSlug: input.project,
      action: input.action,
      card: "card" in input ? input.card : null,
      rev: "rev" in input ? input.rev : null,
      key: at.key,
      title: at.title,
      option: "option" in input ? input.option : null,
      text: "text" in input ? input.text : (at.chosen ?? null),
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .returning();
  return row ? { ok: true, answer: row } : no("already");
}

export type SendResult = { ok: true; answer: AnswerRow } | { ok: true; confirm: { id: string; options: PublicKeyCredentialRequestOptionsJSON } } | Fail;

/** Keeps the answer, or, when it decides something, asks for the owner's passkey first. */
export async function sendAnswer(db: Db, raw: unknown, owner: { userId: string; rpId: string }, now = new Date()): Promise<SendResult> {
  const parsed = answerInputSchema.safeParse(raw);
  if (!parsed.success) return no("invalid");
  const input = parsed.data;
  if (!needsPasskey(input.action)) return store(db, input, now);

  // Said before the passkey sheet opens, not after.
  const at = await target(db, input);
  if (!at.ok) return at;
  const keys = await db.select().from(passkey).where(eq(passkey.userId, owner.userId));
  if (!keys.length) return no("no_passkey");
  const options = await generateAuthenticationOptions({
    rpID: owner.rpId,
    userVerification: "required",
    timeout: CHALLENGE_MS,
    allowCredentials: keys.map((k) => ({ id: k.credentialID, transports: transportsOf(k.transports) })),
  });
  await db.delete(answerChallenge).where(lt(answerChallenge.expiresAt, now));
  const [row] = await db
    .insert(answerChallenge)
    .values({ challenge: options.challenge, userId: owner.userId, answer: input, expiresAt: new Date(now.getTime() + CHALLENGE_MS) })
    .returning({ id: answerChallenge.id });
  return { ok: true, confirm: { id: row.id, options } };
}

type Transports = NonNullable<Parameters<typeof verifyAuthenticationResponse>[0]["credential"]["transports"]>;
const transportsOf = (t: string | null): Transports | undefined => (t ? (t.split(",").filter(Boolean) as Transports) : undefined);

/**
 * The passkey's answer. The challenge is spent whatever happens next, and what gets stored is the answer kept with it,
 * never anything the browser sends now. The card is looked at again: it may have changed while the sheet was open.
 */
export async function confirmAnswer(
  db: Db,
  raw: { id: unknown; response: unknown },
  owner: { userId: string; rpId: string; origin: string },
  now = new Date(),
  verify: typeof verifyAuthenticationResponse = verifyAuthenticationResponse,
): Promise<{ ok: true; answer: AnswerRow } | Fail> {
  const id = z.uuid().safeParse(raw.id);
  if (!id.success) return no("expired");
  const [asked] = await db
    .delete(answerChallenge)
    .where(and(eq(answerChallenge.id, id.data), eq(answerChallenge.userId, owner.userId)))
    .returning();
  if (!asked || asked.expiresAt <= now) return no("expired");

  const response = raw.response as AuthenticationResponseJSON | null;
  if (typeof response?.id !== "string") return no("not_confirmed");
  const [key] = await db.select().from(passkey).where(and(eq(passkey.credentialID, response.id), eq(passkey.userId, owner.userId))).limit(1);
  if (!key) return no("not_confirmed");
  try {
    const out = await verify({
      response,
      expectedChallenge: asked.challenge,
      expectedOrigin: owner.origin,
      expectedRPID: owner.rpId,
      requireUserVerification: true,
      credential: { id: key.credentialID, publicKey: new Uint8Array(Buffer.from(key.publicKey, "base64")), counter: key.counter, transports: transportsOf(key.transports) },
    });
    if (!out.verified) return no("not_confirmed");
    await db.update(passkey).set({ counter: out.authenticationInfo.newCounter }).where(eq(passkey.id, key.id));
  } catch {
    return no("not_confirmed");
  }
  return store(db, asked.answer, now);
}

/** Takes back an answer Plania has not picked up yet; its row, or null when it is too late. */
export async function withdrawAnswer(db: Db, id: unknown): Promise<AnswerRow | null> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return null;
  const [row] = await db
    .delete(answers)
    .where(and(eq(answers.id, parsed.data), eq(answers.status, "pending"), isNull(answers.handedAt)))
    .returning();
  return row ?? null;
}

/** What a screen is given of an answer: plain values only. */
export const answerView = (a: AnswerRow): AnswerView => ({
  id: a.id,
  project: a.projectSlug,
  action: a.action,
  card: a.card,
  rev: a.rev,
  key: a.key,
  title: a.title,
  option: a.option,
  text: a.text,
  // Handed over but not yet acknowledged is, for the owner, already with Plania.
  status: a.status === "pending" && a.handedAt ? "delivered" : a.status,
  reason: a.reason,
  createdAt: a.createdAt.toISOString(),
  updatedAt: a.updatedAt.toISOString(),
});

/** Newest first. */
export const listAnswers = (db: Db, limit = 100): Promise<AnswerRow[]> => db.select().from(answers).orderBy(desc(answers.createdAt)).limit(limit);

// ---------------------------------------------------------------------------
// What /api/sync hands over and may change (apply-snapshot.ts)
// ---------------------------------------------------------------------------

export const ANSWER_STATUS_FOR = { received: "delivered", applied: "applied", refused: "refused" } as const;

/** Never backwards: a late `received` does not reopen a finished answer. */
export const ANSWER_UPDATE_FROM: Record<keyof typeof ANSWER_STATUS_FOR, AnswerStatus[]> = {
  received: ["pending"],
  applied: ["pending", "delivered"],
  refused: ["pending", "delivered"],
};

/** A stored answer as the contract hands it to Plania; none when the row lacks what its action needs. */
export function pendingAnswerOf(a: AnswerRow): PendingAnswer[] {
  const base = { id: a.id, project_slug: a.projectSlug, created_at: a.createdAt.toISOString() };
  if (a.action === "comment") return a.key && a.text ? [{ ...base, action: "comment", key: a.key, text: a.text }] : [];
  if (!a.card || !a.rev) return [];
  const card = { ...base, card: a.card, rev: a.rev };
  if (a.action === "approve") return [{ ...card, action: "approve" }];
  if (a.action === "choose") return a.option ? [{ ...card, action: "choose", option: a.option }] : [];
  return a.text ? [{ ...card, action: a.action, text: a.text }] : [];
}

// ---------------------------------------------------------------------------
// Photos
// ---------------------------------------------------------------------------

export async function putPhoto(db: Db, id: string, jpeg: string): Promise<void> {
  await db.insert(cardPhoto).values({ id, jpeg }).onConflictDoNothing();
}

export async function getPhoto(db: Db, id: string): Promise<Buffer | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const [row] = await db.select({ jpeg: cardPhoto.jpeg }).from(cardPhoto).where(eq(cardPhoto.id, id)).limit(1);
  return row ? Buffer.from(row.jpeg, "base64") : null;
}
