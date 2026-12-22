/**
 * Answers from Light on a real Postgres (PGlite) with the real migrations: what may be answered, the passkey that
 * confirms what decides something (a software authenticator signing for real), and the round trip through the signed
 * doors: handed to Plania until it says what it did, photos asked for once and gone with their card.
 */
import { createHash, generateKeyPairSync, sign as cryptoSign, type KeyObject } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ANSWER_REFUSALS, ANSWER_TEXT_MAX, CARD_ACTIONS, PASSKEY_ACTIONS, RAIL_COLUMNS, syncResponseSchema, type Card, type LightSnapshot } from "@/contract/light-contract";
import type { Db } from "@/db";
import { answerChallenge, answers, cardPhoto, passkey, user } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { ANSWER_MAX, needsPasskey, REASON_WORDS } from "@/lib/answers";
import { ANSWERS_PER_DAY, confirmAnswer, getPhoto, listAnswers, putPhoto, sendAnswer, withdrawAnswer } from "./answers";
import { applySnapshot, claimRequestTs, recordSchemaMismatch } from "./apply-snapshot";
import { sign, SIGNATURE_HEADER, TIMESTAMP_HEADER } from "./signature";
import { createPendingRoute, createPhotoRoute } from "./signed-door";
import { createSyncRoute } from "./sync-route";

const T0 = Date.parse("2026-12-22T12:00:00.000Z");
const at = (ms = 0) => new Date(T0 + ms);
const uuid = (n: number) => `${String(n).padStart(8, "0")}-0000-8000-8000-000000000000`;
const SECRET = "plania-light-test-secret-0123456789";
const owner = { userId: "u1", rpId: "light.example.com", origin: "https://light.example.com" };

const card = (over: Partial<Card> = {}): Card => ({
  id: uuid(1),
  rev: uuid(2),
  body: "Está terminada.",
  options: [],
  actions: ["approve", "changes"],
  effect: "test_copy",
  hold: null,
  changed: [],
  assumed: [],
  findings: [],
  rounds: [],
  round: 1,
  photos: [],
  ...over,
});
const photo = (n: number): Card["photos"][number] => ({ id: uuid(n), label: "Inicio", viewport: "phone", w: 390, h: 844, part: null, old: false });

function snapshot(c: Card | null, over: Partial<LightSnapshot> = {}): LightSnapshot {
  const iso = at().toISOString();
  return {
    schema_version: 4,
    plania_version: "0.9.0",
    heartbeat: false,
    sent_at: iso,
    next_beat_by: iso,
    totals: { in_review: 0, open: 1, done: 0 },
    headline: { primary: "", waiting: "" },
    projects: [
      {
        slug: "filmia",
        title: "Filmia",
        headline: "",
        paused: false,
        changed_at: iso,
        data: {
          initiatives: [{ key: "FIL-I93", title: "Inicio nuevo", status: "Active", next_action: null, pr: null, updated_at: iso }] as never,
          ideas: [],
          running: [],
          te_toca: { count: c ? 1 : 0, items: c ? [{ kind: "question", title: "Mira el módulo", column: "review", key: "FIL-I93", since: null, about: "Inicio nuevo", card: c }] : [] },
          rail: { columns: Object.fromEntries(RAIL_COLUMNS.map((k) => [k, { count: 0, in_progress: false }])) as never, next_key: null, paused: false },
        },
      },
    ],
    activity: [],
    idea_updates: [],
    answer_updates: [],
    ...over,
  };
}

/** An authenticator in software: one ES256 key, signing exactly what a browser would have it sign. */
function authenticator() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" });
  const cose = Buffer.concat([Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21, 0x58, 0x20]), Buffer.from(jwk.x!, "base64url"), Buffer.from([0x22, 0x58, 0x20]), Buffer.from(jwk.y!, "base64url")]);
  const id = Buffer.from("credential-one").toString("base64url");
  let count = 0;
  const assert = (challenge: string, o: { origin?: string; rpId?: string; verified?: boolean; key?: KeyObject; type?: string } = {}) => {
    const clientData = Buffer.from(JSON.stringify({ type: o.type ?? "webauthn.get", challenge, origin: o.origin ?? owner.origin, crossOrigin: false }));
    const counter = Buffer.alloc(4);
    counter.writeUInt32BE(++count);
    const data = Buffer.concat([createHash("sha256").update(o.rpId ?? owner.rpId).digest(), Buffer.from([o.verified === false ? 0x01 : 0x05]), counter]);
    const signature = cryptoSign("sha256", Buffer.concat([data, createHash("sha256").update(clientData).digest()]), o.key ?? privateKey);
    return {
      id,
      rawId: id,
      type: "public-key",
      clientExtensionResults: {},
      response: { clientDataJSON: clientData.toString("base64url"), authenticatorData: data.toString("base64url"), signature: signature.toString("base64url") },
    };
  };
  return { id, publicKey: cose.toString("base64"), assert };
}

let db: Db;
let close: () => Promise<void>;
let device: ReturnType<typeof authenticator>;

beforeEach(async () => {
  ({ db, close } = await createTestDb());
  device = authenticator();
  await db.insert(user).values([
    { id: "u1", name: "O", email: "o@example.com" },
    { id: "u2", name: "X", email: "x@example.com" },
  ]);
  await db.insert(passkey).values({ id: "p1", publicKey: device.publicKey, userId: "u1", credentialID: device.id, counter: 0, deviceType: "multiDevice", backedUp: true, transports: "internal,hybrid" });
  await applySnapshot(db, snapshot(card()), T0, at());
});
afterEach(() => close());

const base = { project: "filmia", card: uuid(1), rev: uuid(2) };
const send = (input: unknown, now = at()) => sendAnswer(db, input, owner, now);
async function ask(input: unknown = { action: "approve", ...base }) {
  const out = await send(input);
  if (!out.ok || !("confirm" in out)) throw new Error(JSON.stringify(out));
  return out.confirm;
}

describe("sending an answer", () => {
  it("keeps «Quiero cambios» and a comment at once: neither approves anything", async () => {
    expect(await send({ action: "changes", ...base, text: "  El botón más grande " })).toMatchObject({ ok: true, answer: { action: "changes", text: "El botón más grande", title: "Inicio nuevo", key: "FIL-I93", status: "pending" } });
    expect(await send({ action: "comment", project: "filmia", key: "FIL-I93", text: "¿Y en tablet?" })).toMatchObject({ ok: true, answer: { action: "comment", card: null, title: "Inicio nuevo" } });
  });

  it("refuses what the stored card does not offer, another version, a gone thing and a task the plan does not list", async () => {
    const error = async (input: unknown) => ((await send(input)) as { error?: string }).error;
    expect(await error({ action: "approve", ...base, rev: uuid(9) })).toBe("changed");
    expect(await error({ action: "approve", ...base, card: uuid(9) })).toBe("gone");
    expect(await error({ action: "approve", ...base, project: "otra" })).toBe("gone");
    expect(await error({ action: "reply", ...base, text: "x" })).toBe("not_allowed");
    expect(await error({ action: "choose", ...base, option: 1 })).toBe("not_allowed");
    expect(await error({ action: "comment", project: "filmia", key: "FIL-1", text: "x" })).toBe("gone");
    expect(await error({ action: "changes", ...base, text: "   " })).toBe("invalid");
    expect(await error({ action: "changes", ...base, text: "x".repeat(ANSWER_TEXT_MAX + 1) })).toBe("invalid");
    expect(await error({ action: "approve", ...base, extra: 1 })).toBe("invalid");
    expect(await listAnswers(db)).toEqual([]);
  });

  it("takes one answer per version of a card, and another only once that one was refused", async () => {
    const first = await send({ action: "changes", ...base, text: "Uno" });
    expect(await send({ action: "changes", ...base, text: "Dos" })).toEqual({ ok: false, error: "already" });
    if (!first.ok || !("answer" in first)) throw new Error("setup");
    await applySnapshot(db, snapshot(card(), { answer_updates: [{ id: first.answer.id, status: "refused", reason: "failed" }] }), T0 + 1, at(1));
    expect(await send({ action: "changes", ...base, text: "Dos" })).toMatchObject({ ok: true });
  });

  it("keeps what the chosen option said, and hands Plania its number", async () => {
    const options = [1, 2].map((n) => ({ n, label: `Opción ${n}`, recommended: false, effect: null, cost: null }));
    await applySnapshot(db, snapshot(card({ options, actions: ["choose", "reply"], effect: null })), T0 + 1, at(1));
    expect((await send({ action: "choose", ...base, option: 3 }))).toEqual({ ok: false, error: "invalid" });
    const c = await ask({ action: "choose", ...base, option: 2 });
    expect(await confirmAnswer(db, { id: c.id, response: device.assert(c.options.challenge) }, owner, at(2))).toMatchObject({ ok: true, answer: { option: 2, text: "Opción 2" } });
    const { response } = await applySnapshot(db, snapshot(card()), T0 + 3, at(3));
    expect(response.pending_answers).toMatchObject([{ action: "choose", option: 2 }]);
    expect(response.pending_answers[0]).not.toHaveProperty("text");
  });

  it("stops at the daily limit", async () => {
    for (let n = 0; n < ANSWERS_PER_DAY; n++) expect((await send({ action: "comment", project: "filmia", key: "FIL-I93", text: `${n}` })).ok).toBe(true);
    expect(await send({ action: "comment", project: "filmia", key: "FIL-I93", text: "una más" })).toEqual({ ok: false, error: "daily_limit" });
  });

  it("can be taken back until Plania picks it up", async () => {
    const a = await send({ action: "changes", ...base, text: "Uno" });
    if (!a.ok || !("answer" in a)) throw new Error("setup");
    expect(await withdrawAnswer(db, "nope")).toBeNull();
    expect(await withdrawAnswer(db, a.answer.id)).toMatchObject({ id: a.answer.id });
    const b = await send({ action: "changes", ...base, text: "Dos" });
    if (!b.ok || !("answer" in b)) throw new Error("setup");
    // Handed over, even before Plania says so: it may be applying it. It keeps coming back in case the answer was lost.
    for (const n of [1, 2]) expect((await applySnapshot(db, snapshot(card()), T0 + n, at(n))).response.pending_answers).toHaveLength(1);
    expect(await withdrawAnswer(db, b.answer.id)).toBeNull();
    expect((await listAnswers(db))[0]).toMatchObject({ status: "pending", handedAt: at(1) });
  });
});

describe("the passkey", () => {
  it("is asked for before anything is stored, and its signature stores exactly what was asked", async () => {
    const confirm = await ask();
    expect(confirm.options).toMatchObject({ rpId: owner.rpId, userVerification: "required", allowCredentials: [{ id: device.id }] });
    expect(await listAnswers(db)).toEqual([]);
    expect(await confirmAnswer(db, { id: confirm.id, response: device.assert(confirm.options.challenge) }, owner, at(1000))).toMatchObject({ ok: true, answer: { action: "approve", card: uuid(1), rev: uuid(2) } });
    expect((await db.select().from(passkey))[0].counter).toBe(1);
  });

  it("works once: the same signature again, or a second try after a failed one, stores nothing", async () => {
    const confirm = await ask();
    const response = device.assert(confirm.options.challenge);
    expect((await confirmAnswer(db, { id: confirm.id, response }, owner, at())).ok).toBe(true);
    expect(await confirmAnswer(db, { id: confirm.id, response }, owner, at())).toEqual({ ok: false, error: "expired" });
    const other = await ask({ action: "approve", ...base });
    expect(await confirmAnswer(db, { id: other.id, response: device.assert("another-challenge") }, owner, at())).toEqual({ ok: false, error: "not_confirmed" });
    expect(await confirmAnswer(db, { id: other.id, response: device.assert(other.options.challenge) }, owner, at())).toEqual({ ok: false, error: "expired" });
    expect(await listAnswers(db)).toHaveLength(1);
  });

  it("refuses another site, another key, no face or fingerprint, a registration, another person and an old request", async () => {
    const stranger = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey;
    for (const o of [{ origin: "https://evil.example" }, { rpId: "evil.example" }, { verified: false }, { key: stranger }, { type: "webauthn.create" }]) {
      const c = await ask();
      expect(await confirmAnswer(db, { id: c.id, response: device.assert(c.options.challenge, o) }, owner, at()), JSON.stringify(Object.keys(o))).toEqual({ ok: false, error: "not_confirmed" });
    }
    const theirs = await ask();
    expect(await confirmAnswer(db, { id: theirs.id, response: device.assert(theirs.options.challenge) }, { ...owner, userId: "u2" }, at())).toEqual({ ok: false, error: "expired" });
    const old = await ask();
    expect(await confirmAnswer(db, { id: old.id, response: device.assert(old.options.challenge) }, owner, at(5 * 60_000 + 1))).toEqual({ ok: false, error: "expired" });
    for (const response of [null, {}, { id: 3 }, "x"]) {
      const c = await ask();
      expect((await confirmAnswer(db, { id: c.id, response }, owner, at())).ok).toBe(false);
    }
    expect(await listAnswers(db)).toEqual([]);
  });

  it("looks at the card again: a version that arrived while the sheet was open is not approved", async () => {
    const c = await ask();
    await applySnapshot(db, snapshot(card({ rev: uuid(3) })), T0 + 1, at(1));
    expect(await confirmAnswer(db, { id: c.id, response: device.assert(c.options.challenge) }, owner, at(2))).toEqual({ ok: false, error: "changed" });
  });

  it("without one, says so, and expired requests are cleaned up", async () => {
    await ask();
    await ask({ action: "approve", ...base });
    await sendAnswer(db, { action: "approve", ...base }, owner, at(6 * 60_000));
    expect(await db.select().from(answerChallenge)).toHaveLength(1);
    await db.delete(passkey).where(eq(passkey.userId, "u1"));
    expect(await send({ action: "approve", ...base })).toEqual({ ok: false, error: "no_passkey" });
  });
});

describe("the signed doors", () => {
  let clock = T0;
  const post = (path: string, body: unknown, secret = SECRET) => {
    const raw = JSON.stringify(body);
    const ts = String(clock);
    return new Request(`http://localhost${path}`, { method: "POST", headers: { [TIMESTAMP_HEADER]: ts, [SIGNATURE_HEADER]: sign(secret, ts, raw) }, body: raw });
  };
  const sync = async (body: unknown) => {
    clock += 1000;
    const res = await createSyncRoute({
      secret: SECRET,
      now: () => clock,
      rateLimit: async () => ({ ok: true }),
      claimRequestTs: (ts) => claimRequestTs(db, ts),
      recordSchemaMismatch: (v) => recordSchemaMismatch(db, v),
      applySnapshot: (snap, ts, prev) => applySnapshot(db, snap, ts, new Date(clock), prev),
    })(post("/api/sync", body));
    expect(res.status).toBe(200);
    return syncResponseSchema.parse(await res.json());
  };
  beforeEach(() => {
    clock = T0;
  });

  it("hand every answer over until Plania says what it did, on the heartbeat path too, and never move it back", async () => {
    const a = await send({ action: "changes", ...base, text: "Más grande" });
    const c = await send({ action: "comment", project: "filmia", key: "FIL-I93", text: "¿Y en tablet?" }, at(1));
    if (!a.ok || !("answer" in a) || !c.ok || !("answer" in c)) throw new Error("setup");
    const beat = snapshot(card(), { heartbeat: true });
    for (let n = 0; n < 2; n++) {
      expect((await sync(beat)).pending_answers).toEqual([
        { id: a.answer.id, project_slug: "filmia", created_at: at().toISOString(), action: "changes", card: uuid(1), rev: uuid(2), text: "Más grande" },
        { id: c.answer.id, project_slug: "filmia", created_at: at(1).toISOString(), action: "comment", key: "FIL-I93", text: "¿Y en tablet?" },
      ]);
    }
    expect((await sync({ ...beat, answer_updates: [{ id: a.answer.id, status: "received" }] })).pending_answers.map((p) => p.id)).toEqual([c.answer.id]);
    await sync({ ...beat, answer_updates: [{ id: a.answer.id, status: "applied" }, { id: c.answer.id, status: "refused", reason: "gone" }] });
    await sync({ ...beat, answer_updates: [{ id: a.answer.id, status: "received" }, { id: a.answer.id, status: "refused", reason: "late" }] });
    const rows = await listAnswers(db);
    expect(rows.map((r) => [r.action, r.status, r.reason])).toEqual([
      ["comment", "refused", "gone"],
      ["changes", "applied", null],
    ]);
  });

  it("notify what was not applied, and an applied one only when the owner has likely left", async () => {
    const one = async (now: Date) => {
      const a = await send({ action: "comment", project: "filmia", key: "FIL-I93", text: "x" }, now);
      if (!a.ok || !("answer" in a)) throw new Error("setup");
      return a.answer.id;
    };
    const push = async (u: LightSnapshot["answer_updates"], now: Date) => (await applySnapshot(db, snapshot(card(), { answer_updates: u }), now.getTime(), now)).push;
    expect(await push([{ id: await one(at()), status: "applied" }], at(5000))).toBeNull();
    expect(await push([{ id: await one(at()), status: "applied" }], at(10 * 60_000))).toEqual({ count: 1, item: null, answer: { projectSlug: "filmia", title: "Inicio nuevo", applied: true } });
    expect(await push([{ id: await one(at()), status: "refused", reason: "late" }], at(5000))).toMatchObject({ answer: { applied: false } });
  });

  it("ask for the photos a card names, keep them while it waits, and drop them with it", async () => {
    const two = snapshot(card({ photos: [photo(11), photo(12)] }));
    expect((await sync(two)).wanted_photos).toEqual([uuid(11), uuid(12)]);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    const door = createPhotoRoute({ secret: SECRET, now: () => clock, rateLimit: async () => ({ ok: true }), put: (id, j) => putPhoto(db, id, j) });
    const body = { schema_version: 4, id: uuid(11), jpeg: jpeg.toString("base64") };
    expect((await door(post("/api/photos", body))).status).toBe(200);
    expect((await door(post("/api/photos", body))).status).toBe(200);
    expect(await getPhoto(db, uuid(11))).toEqual(jpeg);
    expect((await sync(two)).wanted_photos).toEqual([uuid(12)]);
    // A heartbeat leaves the stored cards alone, so it drops no photo.
    await sync({ ...snapshot(null), heartbeat: true });
    expect(await db.select().from(cardPhoto)).toHaveLength(1);
    await sync(snapshot(null));
    expect(await db.select().from(cardPhoto)).toEqual([]);
    expect(await getPhoto(db, "../etc")).toBeNull();
  });

  it("refuse a photo or a question that is unsigned, late, too big, of another version or not a JPEG, echoing nothing", async () => {
    let stored = 0;
    const photos = createPhotoRoute({ secret: SECRET, now: () => clock, rateLimit: async () => ({ ok: true }), put: async () => void stored++ });
    const pending = createPendingRoute({ secret: SECRET, now: () => clock, pending: async () => true });
    const body = { schema_version: 4, id: uuid(11), jpeg: Buffer.from("<svg onload=secreto>").toString("base64") };
    const res = await photos(post("/api/photos", body));
    expect([res.status, await res.json()]).toEqual([422, { ok: false, error: "contract", fields: ["jpeg"] }]);
    expect((await photos(post("/api/photos", body, "another"))).status).toBe(401);
    expect((await photos(post("/api/photos", { ...body, schema_version: 3 }))).status).toBe(409);
    expect((await photos(post("/api/photos", { ...body, extra: 1 }))).status).toBe(422);
    expect((await photos(post("/api/photos", { ...body, jpeg: "A".repeat(1_100_000) }))).status).toBe(413);
    expect((await createPhotoRoute({ secret: SECRET, rateLimit: async () => ({ ok: false, retryAfterS: 1 }), put: async () => {} })(post("/api/photos", body))).status).toBe(429);
    expect(stored).toBe(0);

    const ask = { schema_version: 4, ask: "pending" };
    expect(await (await pending(post("/api/pending", ask))).json()).toEqual({ ok: true, pending: true });
    expect((await pending(post("/api/pending", ask, "another"))).status).toBe(401);
    const late = post("/api/pending", ask);
    clock += 6 * 60_000;
    expect((await pending(late)).status).toBe(401);
    expect((await pending(post("/api/pending", { ...ask, more: 1 }))).status).toBe(422);
    expect((await createPendingRoute({ secret: undefined, pending: async () => true })(post("/api/pending", ask))).status).toBe(503);
  });

  it("forget finished answers after 90 days", async () => {
    const a = await send({ action: "comment", project: "filmia", key: "FIL-I93", text: "x" });
    if (!a.ok || !("answer" in a)) throw new Error("setup");
    await applySnapshot(db, snapshot(card(), { answer_updates: [{ id: a.answer.id, status: "applied" }] }), T0 + 1, at(1));
    await applySnapshot(db, snapshot(card()), T0 + 2, at(91 * 86_400_000));
    expect(await db.select().from(answers)).toEqual([]);
  });
});

it("the screen's words cover the contract", () => {
  expect(ANSWER_MAX).toBe(ANSWER_TEXT_MAX);
  expect(Object.keys(REASON_WORDS).sort()).toEqual([...ANSWER_REFUSALS].sort());
  expect(CARD_ACTIONS.filter(needsPasskey)).toEqual([...PASSKEY_ACTIONS]);
});
