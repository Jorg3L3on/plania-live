/**
 * Web push: the host allowlist, the payload, sending over a fake push service (PGlite for the subscriptions), and
 * `/api/push` refusing everything it should without echoing a value.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { pushSubscription } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import type { Access } from "./access";
import {
  buildPushPayload,
  createPushRoute,
  dbPushStore,
  isAllowedPushEndpoint,
  PUSH_MAX_SUBSCRIPTIONS,
  pushConfig,
  sendWaitingPush,
  type PushConfig,
  type PushStore,
  type WaitingPush,
} from "./push";

const CANARY = "CANARY7q";
const ORIGIN = "https://light.example.com";
const CONFIG: PushConfig = { publicKey: "BPUBLIC", privateKey: "private", subject: "mailto:owner@example.com" };
const FCM = "https://fcm.googleapis.com/fcm/send/abc123";
const sub = (endpoint: string, discreet = false) => ({ endpoint, keys: { p256dh: "BKEY", auth: "AUTH" }, discreet });

describe("isAllowedPushEndpoint", () => {
  it.each([
    FCM,
    "https://web.push.apple.com/QGx",
    "https://api.push.apple.com/x",
    "https://wns2-par02p.notify.windows.com/w/?token=x",
    "https://updates.push.services.mozilla.com/wpush/v2/x",
    "https://eu.push.services.mozilla.com/wpush/v2/x",
  ])("allows %s", (url) => {
    expect(isAllowedPushEndpoint(url)).toBe(true);
  });

  it.each([
    "http://fcm.googleapis.com/fcm/send/x",
    "https://fcm.googleapis.com.evil.example/x",
    "https://evilpush.apple.com/x",
    "https://push.apple.com.example/x",
    "https://notify.windows.com/x",
    "https://127.0.0.1/x",
    "https://localhost/x",
    "https://192.168.1.10:3737/x",
    "https://fcm.googleapis.com:8443/x",
    "https://user:pw@fcm.googleapis.com/x",
    "https://example.com/x",
    "javascript:alert(1)",
    "not a url",
    42,
  ])("refuses %s", (url) => {
    expect(isAllowedPushEndpoint(url)).toBe(false);
  });
});

describe("pushConfig", () => {
  it("is on only with all three variables and a mailto or https subject", () => {
    const env = { VAPID_PUBLIC_KEY: "a", VAPID_PRIVATE_KEY: "b", VAPID_SUBJECT: "mailto:x@y.z" } as unknown as NodeJS.ProcessEnv;
    expect(pushConfig(env)).toEqual({ publicKey: "a", privateKey: "b", subject: "mailto:x@y.z" });
    expect(pushConfig({ ...env, VAPID_SUBJECT: "" })).toBeNull();
    expect(pushConfig({ ...env, VAPID_SUBJECT: "http://x" })).toBeNull();
    expect(pushConfig({} as NodeJS.ProcessEnv)).toBeNull();
  });
});

const PUSH: WaitingPush = { count: 3, item: { projectSlug: "filo", projectTitle: "Filo", kind: "plan", title: "Exportar a EPUB", about: null } };

describe("buildPushPayload", () => {
  it("says only that something waits on a discreet device", () => {
    expect(buildPushPayload(true, PUSH)).toEqual({ title: "Algo te espera", body: "Abre Light para verlo.", url: "/", count: 3 });
  });

  it("names the project, the verb and the item otherwise", () => {
    expect(buildPushPayload(false, PUSH)).toEqual({
      title: "Te toca en Filo y 2 más",
      body: "Aprobar plan: Exportar a EPUB",
      url: "/p/filo#te-toca",
      count: 3,
    });
    expect(buildPushPayload(false, { ...PUSH, count: 1 }).title).toBe("Te toca en Filo");
    // v3: a step's title is the agent's instruction; the push names the work instead.
    const step = { ...PUSH.item!, kind: "step" as const, title: "add NumberOfFiles 8192 to the plist", about: "Límites de archivos de Plania" };
    expect(buildPushPayload(false, { ...PUSH, item: step }).body).toBe("Hacer a mano: Límites de archivos de Plania");
    const verbs = (["question", "delivery", "step"] as const).map((kind) => buildPushPayload(false, { ...PUSH, item: { ...PUSH.item!, kind } }).body);
    expect(verbs).toEqual(["Responder: Exportar a EPUB", "Aceptar: Exportar a EPUB", "Hacer a mano: Exportar a EPUB"]);
  });
});

describe("on Postgres", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeEach(async () => {
    ({ db, close } = await createTestDb());
  });
  afterEach(async () => {
    await close();
  });

  it("sends once to every allowed subscription, drops gone ones and skips hosts off the list", async () => {
    await db.insert(pushSubscription).values([
      { endpoint: FCM, p256dh: "k", auth: "a", discreet: false },
      { endpoint: "https://web.push.apple.com/gone", p256dh: "k", auth: "a", discreet: true },
      // Written straight to the table: the route would never accept it.
      { endpoint: "https://192.168.1.10:3737/mac", p256dh: "k", auth: "a", discreet: true },
    ]);
    const sent: { endpoint: string; payload: unknown }[] = [];
    await sendWaitingPush(db, PUSH, {
      config: CONFIG,
      send: async (target, payload) => {
        sent.push({ endpoint: target.endpoint, payload: JSON.parse(payload) });
        if (target.endpoint.endsWith("/gone")) throw Object.assign(new Error("gone"), { statusCode: 410 });
        return { statusCode: 201 };
      },
    });
    expect(sent.map((s) => s.endpoint).sort()).toEqual([FCM, "https://web.push.apple.com/gone"]);
    expect(sent.find((s) => s.endpoint === FCM)?.payload).toEqual({
      title: "Te toca en Filo y 2 más",
      body: "Aprobar plan: Exportar a EPUB",
      url: "/p/filo#te-toca",
      count: 3,
    });
    const left = await db.select().from(pushSubscription);
    expect(left.map((s) => s.endpoint).sort()).toEqual(["https://192.168.1.10:3737/mac", FCM]);
    expect(left.find((s) => s.endpoint === FCM)?.lastSentAt).toBeInstanceOf(Date);
  });

  it("does nothing without VAPID, and gives up quickly on a push service that hangs", async () => {
    await db.insert(pushSubscription).values({ endpoint: FCM, p256dh: "k", auth: "a" });
    let called = false;
    await sendWaitingPush(db, PUSH, { config: null, send: async () => ((called = true), { statusCode: 201 }) });
    expect(called).toBe(false);

    const started = Date.now();
    await sendWaitingPush(db, PUSH, { config: CONFIG, timeoutMs: 50, send: () => new Promise(() => {}) });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(await db.$count(pushSubscription)).toBe(1);
  });

  it("upserts by endpoint and keeps the newest 10", async () => {
    const store = dbPushStore(db);
    for (let i = 0; i < PUSH_MAX_SUBSCRIPTIONS + 2; i++) await store.upsert(sub(`${FCM}/${i}`));
    await store.upsert({ ...sub(`${FCM}/11`), discreet: true });
    const rows = await db.select().from(pushSubscription);
    expect(rows).toHaveLength(PUSH_MAX_SUBSCRIPTIONS);
    expect(rows.map((r) => r.endpoint)).not.toContain(`${FCM}/0`);
    expect(rows.find((r) => r.endpoint === `${FCM}/11`)?.discreet).toBe(true);
    expect(await store.remove(`${FCM}/11`)).toBe(true);
    expect(await store.remove(`${FCM}/11`)).toBe(false);
  });
});

describe("/api/push", () => {
  function setup(opts: { access?: Access; config?: PushConfig | null } = {}) {
    const saved: unknown[] = [];
    const audits: [string, string][] = [];
    const store: PushStore = {
      upsert: async (s) => void saved.push(s),
      remove: async () => true,
    };
    const route = createPushRoute({
      access: async () => opts.access ?? "owner",
      origin: ORIGIN,
      config: () => (opts.config === undefined ? CONFIG : opts.config),
      store: () => store,
      audit: async (kind, detail) => void audits.push([kind, detail]),
    });
    return { route, saved, audits };
  }

  const req = (method: string, body?: unknown, origin = ORIGIN) =>
    new Request(`${ORIGIN}/api/push`, {
      method,
      headers: { "content-type": "application/json", origin },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });

  async function clean(res: Response, status: number, error: string, audits: [string, string][]) {
    const text = await res.text();
    expect(res.status).toBe(status);
    expect(JSON.parse(text).error).toBe(error);
    expect(text).not.toContain(CANARY);
    expect(JSON.stringify(audits)).not.toContain(CANARY);
    return JSON.parse(text);
  }

  it("serves the public key to the owner", async () => {
    const { route } = setup();
    const res = await route.GET(new Request(`${ORIGIN}/api/push`));
    expect(await res.json()).toEqual({ publicKey: "BPUBLIC" });
  });

  it("stores a subscription to a known push service and audits it", async () => {
    const { route, saved, audits } = setup();
    const res = await route.POST(req("POST", sub(FCM)));
    expect(res.status).toBe(200);
    expect(saved).toEqual([sub(FCM)]);
    expect(audits).toEqual([["push_on", "full"]]);
    expect((await route.DELETE(req("DELETE", { endpoint: FCM }))).status).toBe(200);
    expect(audits[1]).toEqual(["push_off", "device"]);
  });

  it("refuses every error path without echoing a value", async () => {
    const canarySub = {
      endpoint: `https://${CANARY}.example.com/${CANARY}`,
      keys: { p256dh: CANARY, auth: CANARY },
      discreet: false,
    };
    let s = setup({ access: "anonymous" });
    await clean(await s.route.GET(new Request(`${ORIGIN}/api/push?x=${CANARY}`)), 401, "unauthorized", s.audits);
    await clean(await s.route.POST(req("POST", canarySub)), 401, "unauthorized", s.audits);
    s = setup({ access: "denied" });
    await clean(await s.route.DELETE(req("DELETE", { endpoint: CANARY })), 401, "unauthorized", s.audits);

    s = setup();
    await clean(await s.route.POST(req("POST", canarySub, `https://${CANARY}.example`)), 403, "bad_origin", s.audits);
    await clean(await s.route.POST(req("POST", canarySub, "")), 403, "bad_origin", s.audits);
    await clean(await s.route.POST(req("POST", `{"${CANARY}":`)), 400, "bad_json", s.audits);
    const notAllowed = await clean(await s.route.POST(req("POST", canarySub)), 422, "endpoint_not_allowed", s.audits);
    expect(notAllowed.fields).toEqual(["endpoint"]);
    const invalid = await clean(
      await s.route.POST(req("POST", { ...canarySub, endpoint: FCM, keys: { p256dh: `${CANARY}!`, auth: 7 }, discreet: CANARY, [CANARY]: 1 })),
      422,
      "invalid",
      s.audits,
    );
    expect(invalid.fields).toEqual(expect.arrayContaining(["keys.p256dh", "keys.auth", "discreet"]));
    await clean(await s.route.POST(req("POST", { endpoint: CANARY.repeat(2000) })), 413, "too_large", s.audits);
    await clean(await s.route.DELETE(req("DELETE", { endpoint: CANARY, extra: CANARY })), 422, "invalid", s.audits);
    expect(s.saved).toEqual([]);

    s = setup({ config: null });
    await clean(await s.route.GET(new Request(`${ORIGIN}/api/push`)), 404, "not_configured", s.audits);
    await clean(await s.route.POST(req("POST", canarySub)), 404, "not_configured", s.audits);

    const failing = createPushRoute({
      access: async () => "owner",
      origin: ORIGIN,
      config: () => CONFIG,
      store: () => ({
        upsert: async () => {
          throw new Error(`insert failed: ${CANARY}`);
        },
        remove: async () => false,
      }),
      audit: async () => {},
    });
    await clean(await failing.POST(req("POST", sub(FCM))), 503, "storage_unavailable", []);
  });
});
