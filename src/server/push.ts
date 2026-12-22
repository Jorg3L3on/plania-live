/**
 * Web push (decision D5): when a stored snapshot makes the number of things waiting on the owner (the sum of
 * `te_toca.count`) rise above the stored one, every subscribed device gets one notification.
 *
 * Light only ever calls known push services (`isAllowedPushEndpoint`), checked when a device subscribes and
 * again before each send, so a subscription can't make Light open a connection to an arbitrary host (and so
 * never to the Mac). Sending happens after the sync response is decided (`after()` in the route), with a short
 * timeout, and never throws. Without `VAPID_*` push is simply off.
 */
import { desc, eq, notInArray } from "drizzle-orm";
import { sendNotification } from "web-push";
import { z } from "zod";
import type { LightSnapshot } from "@/contract/light-contract";
import { runBatch, type Db } from "@/db";
import { pushSubscription } from "@/db/schema";
import type { AuditKind } from "./audit";
import { guardOwner, jsonError, readJson, type OwnerDoorDeps } from "./owner-door";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export type PushConfig = { publicKey: string; privateKey: string; subject: string };

/** All three `VAPID_*` set (subject a `mailto:` or https URL), or null: push is off. */
export function pushConfig(env: NodeJS.ProcessEnv = process.env): PushConfig | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  const subject = env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) return null;
  if (!/^(mailto:|https:\/\/)/.test(subject)) return null;
  return { publicKey, privateKey, subject };
}

// ---------------------------------------------------------------------------
// Where Light may send a push
// ---------------------------------------------------------------------------

/** Exact hosts, and suffixes (with the leading dot, so `evilpush.apple.com.example` and `xpush.apple.com` fail). */
const PUSH_HOSTS = new Set(["fcm.googleapis.com", "updates.push.services.mozilla.com"]);
const PUSH_HOST_SUFFIXES = [".push.apple.com", ".notify.windows.com", ".push.services.mozilla.com"];

/** Chrome/Edge (FCM), Safari (APNs web push), Windows (WNS) and Firefox (autopush), over https on the default port. */
export function isAllowedPushEndpoint(endpoint: unknown): boolean {
  if (typeof endpoint !== "string" || endpoint.length > 2048) return false;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return PUSH_HOSTS.has(host) || PUSH_HOST_SUFFIXES.some((s) => host.endsWith(s) && host.length > s.length);
}

// ---------------------------------------------------------------------------
// What the notification says
// ---------------------------------------------------------------------------

type TeTocaKind = LightSnapshot["projects"][number]["data"]["te_toca"]["items"][number]["kind"];

export const PUSH_VERBS: Record<TeTocaKind, string> = {
  question: "Responder",
  plan: "Aprobar plan",
  delivery: "Aceptar",
  step: "Hacer a mano",
};

/** What a stored snapshot hands to the push: the new total and the first thing that started waiting. */
export type WaitingPush = {
  count: number;
  /** about: what the work is called (contract v3), when Plania says. */
  item: { projectSlug: string; projectTitle: string; kind: TeTocaKind; title: string; about: string | null } | null;
  /** Instead of an item: what became of an answer the owner gave on Light. */
  answer?: { projectSlug: string; title: string; applied: boolean };
};

/** An answer applied this soon after it was given needs no notice: the owner is still looking at the screen. */
export const NOTIFY_APPLIED_AFTER_MS = 2 * 60_000;

export type PushPayload = { title: string; body: string; url: string; count: number };

export function totalWaiting(projects: LightSnapshot["projects"]): number {
  return projects.reduce((n, p) => n + p.data.te_toca.count, 0);
}

type TeTocaItem = LightSnapshot["projects"][number]["data"]["te_toca"]["items"][number];

/**
 * The first item that wasn't waiting before (same project, kind and title), else the first item of a project whose
 * count rose, else null. `before` maps project slug to its previous `te_toca.items`.
 */
export function firstNewWaiting(
  projects: LightSnapshot["projects"],
  before: Map<string, { count: number; items: TeTocaItem[] }>,
): WaitingPush["item"] {
  const key = (i: TeTocaItem) => `${i.kind}\u0000${i.title}`;
  for (const p of projects) {
    const old = new Set((before.get(p.slug)?.items ?? []).map(key));
    const fresh = p.data.te_toca.items.find((i) => !old.has(key(i)));
    if (fresh) return { projectSlug: p.slug, projectTitle: p.title, kind: fresh.kind, title: fresh.title, about: fresh.about ?? null };
  }
  for (const p of projects) {
    const first = p.data.te_toca.items[0];
    if (first && p.data.te_toca.count > (before.get(p.slug)?.count ?? 0)) {
      return { projectSlug: p.slug, projectTitle: p.title, kind: first.kind, title: first.title, about: first.about ?? null };
    }
  }
  return null;
}

/**
 * Exactly `{ title, body, url, count }`: where it waits and how many more, what the owner does, and a link to that
 * project's «Te toca». A discreet device learns only that something waits.
 */
export function buildPushPayload(discreet: boolean, push: WaitingPush): PushPayload {
  if (push.answer && !discreet) {
    return {
      title: push.answer.applied ? "Plania aplicó tu respuesta" : "Tu respuesta no se aplicó",
      body: push.answer.title,
      url: "/respuestas",
      count: push.count,
    };
  }
  if (push.answer) return { title: "Hay noticias de tu respuesta", body: "Abre Light para verlas.", url: "/respuestas", count: push.count };
  if (discreet || !push.item) {
    return { title: "Algo te espera", body: "Abre Light para verlo.", url: "/", count: push.count };
  }
  const { item } = push;
  const others = push.count - 1;
  return {
    title: others > 0 ? `Te toca en ${item.projectTitle} y ${others} más` : `Te toca en ${item.projectTitle}`,
    body: `${PUSH_VERBS[item.kind]}: ${item.about ?? item.title}`,
    url: `/p/${item.projectSlug}#te-toca`,
    count: push.count,
  };
}

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------

export const PUSH_TIMEOUT_MS = 4000;

export type PushTarget = { endpoint: string; p256dh: string; auth: string };
/** Resolves with the push service's status code; rejects with `{ statusCode }` on an error answer. */
export type PushSender = (target: PushTarget, payload: string) => Promise<{ statusCode: number }>;

export function webPushSender(config: PushConfig, timeoutMs = PUSH_TIMEOUT_MS): PushSender {
  return async (target, payload) => {
    const res = await sendNotification(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
      payload,
      {
        vapidDetails: { subject: config.subject, publicKey: config.publicKey, privateKey: config.privateKey },
        TTL: 6 * 3600,
        urgency: "normal",
        timeout: timeoutMs,
      },
    );
    return { statusCode: res.statusCode };
  };
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error("timeout")), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

function statusOf(err: unknown): number | null {
  const code = (err as { statusCode?: unknown } | null)?.statusCode;
  return typeof code === "number" ? code : null;
}

/**
 * One notification to every subscription. Gone subscriptions (404/410) are deleted; a subscription whose endpoint
 * is no longer on the allowlist is skipped. Never throws.
 */
export async function sendWaitingPush(
  db: Db,
  push: WaitingPush,
  opts: { config?: PushConfig | null; send?: PushSender; timeoutMs?: number; now?: Date } = {},
): Promise<void> {
  try {
    const config = opts.config === undefined ? pushConfig() : opts.config;
    if (!config) return;
    const timeoutMs = opts.timeoutMs ?? PUSH_TIMEOUT_MS;
    const send = opts.send ?? webPushSender(config, timeoutMs);
    const subs = await db.select().from(pushSubscription);
    await Promise.all(
      subs.map(async (s) => {
        if (!isAllowedPushEndpoint(s.endpoint)) return;
        const payload = JSON.stringify(buildPushPayload(s.discreet, push));
        try {
          await withTimeout(send({ endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth }, payload), timeoutMs);
          await db.update(pushSubscription).set({ lastSentAt: opts.now ?? new Date() }).where(eq(pushSubscription.id, s.id));
        } catch (err) {
          const status = statusOf(err);
          if (status === 404 || status === 410) {
            await db.delete(pushSubscription).where(eq(pushSubscription.id, s.id));
          }
        }
      }),
    );
  } catch {
    // Push is best effort: it must never break or slow the sync.
  }
}

// ---------------------------------------------------------------------------
// Subscriptions
// ---------------------------------------------------------------------------

export const PUSH_MAX_SUBSCRIPTIONS = 10;

export type PushSubscriptionInput = { endpoint: string; keys: { p256dh: string; auth: string }; discreet: boolean };

export type PushStore = {
  upsert(sub: PushSubscriptionInput): Promise<void>;
  /** true when a subscription was removed. */
  remove(endpoint: string): Promise<boolean>;
};

/** Upsert by endpoint; past 10 devices the oldest go. */
export function dbPushStore(db: Db): PushStore {
  return {
    async upsert(sub) {
      const row = { endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, discreet: sub.discreet };
      await runBatch(db, (d) => [
        d
          .insert(pushSubscription)
          .values(row)
          .onConflictDoUpdate({
            target: pushSubscription.endpoint,
            set: { p256dh: row.p256dh, auth: row.auth, discreet: row.discreet },
          }),
        d.delete(pushSubscription).where(
          notInArray(
            pushSubscription.id,
            d
              .select({ id: pushSubscription.id })
              .from(pushSubscription)
              .orderBy(desc(pushSubscription.createdAt), desc(pushSubscription.id))
              .limit(PUSH_MAX_SUBSCRIPTIONS),
          ),
        ),
      ]);
    },
    async remove(endpoint) {
      const rows = await db
        .delete(pushSubscription)
        .where(eq(pushSubscription.endpoint, endpoint))
        .returning({ id: pushSubscription.id });
      return rows.length > 0;
    },
  };
}

// ---------------------------------------------------------------------------
// /api/push
// ---------------------------------------------------------------------------

const base64url = z
  .string()
  .min(1)
  .max(256)
  .regex(/^[A-Za-z0-9_-]+={0,2}$/);

export const pushSubscribeSchema = z
  .object({
    endpoint: z.string().min(1).max(2048),
    keys: z.object({ p256dh: base64url, auth: base64url }).strict(),
    discreet: z.boolean(),
  })
  .strict();

export const pushUnsubscribeSchema = z.object({ endpoint: z.string().min(1).max(2048) }).strict();

const BODY_MAX = 8 * 1024;

export type PushRouteDeps = OwnerDoorDeps & {
  config: () => PushConfig | null;
  store: () => PushStore;
  audit: (kind: Extract<AuditKind, "push_on" | "push_off">, detail: string) => Promise<void>;
};

/** `GET` the public key, `POST` a subscription, `DELETE` one. Owner session only; writes also check `Origin`. */
export function createPushRoute(deps: PushRouteDeps) {
  return {
    async GET(request: Request): Promise<Response> {
      const denied = await guardOwner(request, deps, { sameOrigin: false });
      if (denied) return denied;
      const config = deps.config();
      if (!config) return jsonError(404, "not_configured");
      return Response.json({ publicKey: config.publicKey }, { headers: { "cache-control": "no-store" } });
    },

    async POST(request: Request): Promise<Response> {
      const denied = await guardOwner(request, deps, { sameOrigin: true });
      if (denied) return denied;
      if (!deps.config()) return jsonError(404, "not_configured");
      const body = await readJson(request, pushSubscribeSchema, BODY_MAX);
      if (!body.ok) return body.response;
      if (!isAllowedPushEndpoint(body.data.endpoint)) return jsonError(422, "endpoint_not_allowed", ["endpoint"]);
      try {
        await deps.store().upsert(body.data);
      } catch {
        return jsonError(503, "storage_unavailable");
      }
      await deps.audit("push_on", body.data.discreet ? "discreet" : "full");
      return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
    },

    async DELETE(request: Request): Promise<Response> {
      const denied = await guardOwner(request, deps, { sameOrigin: true });
      if (denied) return denied;
      const body = await readJson(request, pushUnsubscribeSchema, BODY_MAX);
      if (!body.ok) return body.response;
      let removed: boolean;
      try {
        removed = await deps.store().remove(body.data.endpoint);
      } catch {
        return jsonError(503, "storage_unavailable");
      }
      if (removed) await deps.audit("push_off", "device");
      return Response.json({ ok: true, removed }, { headers: { "cache-control": "no-store" } });
    },
  };
}
