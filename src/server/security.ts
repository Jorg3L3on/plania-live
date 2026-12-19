/**
 * What Salud shows about Light's own doors (sessions, connected Claude clients, passkeys, TOTP) and the two
 * writes it allows on Light's auth tables: sign out the other sessions, revoke a client. Nothing here touches
 * Plania data, and nothing returned carries an IP address, a token, a secret or an email.
 */
import { and, desc, eq, gt, inArray, isNull, lt, max, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { runBatch } from "@/db";
import {
  oauthAccessToken,
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
  passkey,
  session,
  user,
} from "@/db/schema";
import { passkeysAvailable } from "@/lib/auth-config";
import type { ClientRow, PasskeyRow, SecurityPanelsProps, SessionRow } from "@/components/salud/security";
import { SESSION_MAX_AGE_MS } from "./access";

const DAY_MS = 24 * 60 * 60 * 1000;

export type SessionInfo = {
  id: string;
  current: boolean;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
  /** «Chrome · Windows», from the user agent; «Dispositivo desconocido» when there is none. */
  device: string;
};
export type ClientInfo = {
  clientId: string;
  name: string | null;
  kind: "cimd" | "registered";
  createdAt: Date | null;
  /** Newest access or refresh token issued to it. */
  lastUsedAt: Date | null;
  /** Has a consent or a live refresh token. */
  connected: boolean;
};
export type PasskeyInfo = { id: string; name: string | null; createdAt: Date | null };
export type Security = {
  sessions: SessionInfo[];
  clients: ClientInfo[];
  passkeys: PasskeyInfo[];
  twoFactor: boolean;
  passkeysAvailable: boolean;
};

export const UNKNOWN_DEVICE = "Dispositivo desconocido";

/** A deliberately small user-agent reading: browser and system, nothing that identifies the device further. */
export function describeDevice(userAgent: string | null | undefined): string {
  const ua = userAgent ?? "";
  const browser =
    /Edg(e|A|iOS)?\//.test(ua) ? "Edge"
    : /OPR\/|Opera/.test(ua) ? "Opera"
    : /SamsungBrowser\//.test(ua) ? "Samsung Internet"
    : /Firefox\/|FxiOS\//.test(ua) ? "Firefox"
    : /Chrome\/|CriOS\/|Chromium\//.test(ua) ? "Chrome"
    : /Safari\//.test(ua) && /Version\//.test(ua) ? "Safari"
    : null;
  const system =
    /iPhone|iPad|iPod/.test(ua) ? "iOS"
    : /Android/.test(ua) ? "Android"
    : /CrOS/.test(ua) ? "ChromeOS"
    : /Windows/.test(ua) ? "Windows"
    : /Mac OS X|Macintosh/.test(ua) ? "macOS"
    : /Linux/.test(ua) ? "Linux"
    : null;
  const parts = [browser, system].filter(Boolean);
  return parts.length ? parts.join(" · ") : UNKNOWN_DEVICE;
}

const isCimd = (discoveryId: string | null | undefined) => discoveryId === "cimd";

/**
 * Everything the security panels need, for the signed-in owner. Sessions past their expiry or the 90-day cap are
 * left out (they no longer open anything). Clients are those that ever got a consent or a token from this user;
 * a registration nobody approved is not a connection and is pruned after a day.
 */
export async function getSecurity(
  db: Db,
  who: { userId: string; sessionId: string | null },
  now: Date = new Date(),
): Promise<Security> {
  const [sessionRows, passkeyRows, [userRow], consentRows, accessRows, refreshRows] = await Promise.all([
    db
      .select({
        id: session.id,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        expiresAt: session.expiresAt,
        userAgent: session.userAgent,
      })
      .from(session)
      .where(
        and(
          eq(session.userId, who.userId),
          gt(session.expiresAt, now),
          gt(session.createdAt, new Date(now.getTime() - SESSION_MAX_AGE_MS)),
        ),
      )
      .orderBy(desc(session.updatedAt)),
    db
      .select({ id: passkey.id, name: passkey.name, createdAt: passkey.createdAt })
      .from(passkey)
      .where(eq(passkey.userId, who.userId))
      .orderBy(passkey.createdAt),
    db.select({ twoFactorEnabled: user.twoFactorEnabled }).from(user).where(eq(user.id, who.userId)).limit(1),
    db
      .selectDistinct({ clientId: oauthConsent.clientId })
      .from(oauthConsent)
      .where(eq(oauthConsent.userId, who.userId)),
    db
      .select({ clientId: oauthAccessToken.clientId, last: max(oauthAccessToken.createdAt) })
      .from(oauthAccessToken)
      .where(eq(oauthAccessToken.userId, who.userId))
      .groupBy(oauthAccessToken.clientId),
    db
      .select({
        clientId: oauthRefreshToken.clientId,
        last: max(oauthRefreshToken.createdAt),
        live: sql<boolean>`bool_or(${oauthRefreshToken.revoked} is null and (${oauthRefreshToken.expiresAt} is null or ${oauthRefreshToken.expiresAt} > ${now.toISOString()}::timestamptz))`,
      })
      .from(oauthRefreshToken)
      .where(eq(oauthRefreshToken.userId, who.userId))
      .groupBy(oauthRefreshToken.clientId),
  ]);

  const consented = new Set(consentRows.map((r) => r.clientId));
  const lastAccess = new Map(accessRows.map((r) => [r.clientId, r.last]));
  const refresh = new Map(refreshRows.map((r) => [r.clientId, r]));
  const clientIds = [...new Set([...consented, ...lastAccess.keys(), ...refresh.keys()])];
  const clientRows = clientIds.length
    ? await db
        .select({
          clientId: oauthClient.clientId,
          name: oauthClient.name,
          discoveryId: oauthClient.clientDiscoveryId,
          createdAt: oauthClient.createdAt,
        })
        .from(oauthClient)
        .where(inArray(oauthClient.clientId, clientIds))
    : [];

  const newest = (...dates: (Date | null | undefined)[]) =>
    dates.reduce<Date | null>((acc, d) => (d && (!acc || d > acc) ? new Date(d) : acc), null);

  const clients: ClientInfo[] = clientRows
    .map((c) => {
      const r = refresh.get(c.clientId);
      return {
        clientId: c.clientId,
        name: c.name ?? null,
        kind: isCimd(c.discoveryId) ? ("cimd" as const) : ("registered" as const),
        createdAt: c.createdAt ?? null,
        lastUsedAt: newest(lastAccess.get(c.clientId), r?.last),
        connected: consented.has(c.clientId) || Boolean(r?.live),
      };
    })
    .sort((a, b) => Number(b.connected) - Number(a.connected) || (b.lastUsedAt?.getTime() ?? 0) - (a.lastUsedAt?.getTime() ?? 0));

  return {
    sessions: sessionRows.map((s) => ({
      id: s.id,
      current: s.id === who.sessionId,
      createdAt: s.createdAt,
      lastSeenAt: s.updatedAt,
      expiresAt: s.expiresAt,
      device: describeDevice(s.userAgent),
    })),
    clients,
    passkeys: passkeyRows.map((p) => ({ id: p.id, name: p.name ?? null, createdAt: p.createdAt ?? null })),
    twoFactor: Boolean(userRow?.twoFactorEnabled),
    passkeysAvailable: passkeysAvailable(),
  };
}

/** The panels' props (dates as ISO strings, which cross into client components). */
export function securityPanelsProps(s: Security): SecurityPanelsProps {
  const iso = (d: Date | null) => (d ? d.toISOString() : null);
  const sessions: SessionRow[] = s.sessions.map((x) => ({
    id: x.id,
    current: x.current,
    device: x.device,
    createdAt: x.createdAt.toISOString(),
    lastSeenAt: x.lastSeenAt.toISOString(),
    expiresAt: x.expiresAt.toISOString(),
  }));
  const clients: ClientRow[] = s.clients.map((c) => ({
    clientId: c.clientId,
    name: c.name,
    kind: c.kind,
    createdAt: iso(c.createdAt),
    lastUsedAt: iso(c.lastUsedAt),
    connected: c.connected,
  }));
  const passkeys: PasskeyRow[] = s.passkeys.map((p) => ({ id: p.id, name: p.name, createdAt: iso(p.createdAt) }));
  return {
    passkey: { passkeys, available: s.passkeysAvailable },
    twoFactor: { enabled: s.twoFactor },
    sessions: { sessions },
    clients: { clients },
  };
}

/** How many other live sessions the owner has (for the audit detail of «Cerrar las demás»). */
export async function countOtherSessions(db: Db, userId: string, currentSessionId: string, now: Date = new Date()) {
  return db.$count(session, and(eq(session.userId, userId), ne(session.id, currentSessionId), gt(session.expiresAt, now)));
}

/**
 * Cuts a client off: its consent, access and refresh tokens go. A registered client's row goes too; a CIMD
 * client's row may stay (it is only a cache of Claude's public metadata document). Returns the kind, or null
 * for an unknown client. Access tokens are signed JWTs, so one already issued works until it expires (1 h).
 */
export async function revokeClient(db: Db, clientId: string): Promise<"cimd" | "registered" | null> {
  const [client] = await db
    .select({ clientId: oauthClient.clientId, discoveryId: oauthClient.clientDiscoveryId })
    .from(oauthClient)
    .where(eq(oauthClient.clientId, clientId))
    .limit(1);
  if (!client) return null;
  const kind = isCimd(client.discoveryId) ? "cimd" : "registered";
  await runBatch(db, (d) => {
    const queries = [
      d.delete(oauthConsent).where(eq(oauthConsent.clientId, clientId)),
      d.delete(oauthAccessToken).where(eq(oauthAccessToken.clientId, clientId)),
      d.delete(oauthRefreshToken).where(eq(oauthRefreshToken.clientId, clientId)),
    ] as const;
    return kind === "registered" ? [...queries, d.delete(oauthClient).where(eq(oauthClient.clientId, clientId))] : [...queries];
  });
  return kind;
}

/**
 * After a successful sign-out the browser drops Light's cached pages and its storage (`Clear-Site-Data`), wrapped
 * around Better Auth's handler in `/api/auth/[...all]`. Not "cookies": Better Auth already expires its own cookies
 * in the same response, and clearing every cookie would also drop the passkey and two-factor helper cookies.
 */
export function withClearSiteData(response: Response, request: Request): Response {
  if (request.method !== "POST" || !response.ok) return response;
  if (!new URL(request.url).pathname.endsWith("/sign-out")) return response;
  const headers = new Headers(response.headers);
  headers.set("Clear-Site-Data", '"cache", "storage"');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/**
 * Deletes registered (non-CIMD) clients older than 24 h that never got a consent or a token: what open dynamic
 * registration leaves behind. Runs before each new registration. Returns how many went.
 */
export async function pruneStaleOAuthClients(db: Db, now: Date = new Date()): Promise<number> {
  const unused = (table: typeof oauthConsent | typeof oauthAccessToken | typeof oauthRefreshToken) =>
    sql`not exists (select 1 from ${table} where ${table.clientId} = ${oauthClient.clientId})`;
  const deleted = await db
    .delete(oauthClient)
    .where(
      and(
        or(isNull(oauthClient.clientDiscoveryId), ne(oauthClient.clientDiscoveryId, "cimd")),
        lt(oauthClient.createdAt, new Date(now.getTime() - DAY_MS)),
        unused(oauthConsent),
        unused(oauthAccessToken),
        unused(oauthRefreshToken),
      ),
    )
    .returning({ id: oauthClient.id });
  return deleted.length;
}
