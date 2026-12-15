import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import {
  oauthAccessToken,
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
  passkey,
  session,
  user,
} from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import {
  countOtherSessions,
  describeDevice,
  getSecurity,
  pruneStaleOAuthClients,
  revokeClient,
  securityPanelsProps,
  UNKNOWN_DEVICE,
} from "./security";

const NOW = new Date("2026-12-15T12:00:00.000Z");
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const later = (ms: number) => new Date(NOW.getTime() + ms);

const CHROME_WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const SAFARI_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await createTestDb());
});
afterAll(() => close());

beforeEach(async () => {
  // Cascades take the sessions, tokens, consents and passkeys.
  await db.delete(oauthClient);
  await db.delete(user);
  await db.insert(user).values({ id: "u1", name: "owner", email: "owner@example.com", emailVerified: true });
});

function client(clientId: string, opts: { cimd?: boolean; createdAt?: Date; name?: string } = {}) {
  return db.insert(oauthClient).values({
    id: `row-${clientId}`,
    clientId,
    name: opts.name ?? null,
    clientDiscoveryId: opts.cimd ? "cimd" : null,
    redirectUris: ["https://claude.ai/api/mcp/auth_callback"],
    createdAt: opts.createdAt ?? ago(2 * DAY),
  });
}

describe("describeDevice", () => {
  it("names the browser and the system, nothing more", () => {
    expect(describeDevice(CHROME_WINDOWS)).toBe("Chrome · Windows");
    expect(describeDevice(SAFARI_IPHONE)).toBe("Safari · iOS");
    expect(describeDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 14.6; rv:133.0) Gecko/20100101 Firefox/133.0")).toBe("Firefox · macOS");
    expect(
      describeDevice("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 EdgA/131.0"),
    ).toBe("Edge · Android");
    expect(describeDevice("curl/8.0")).toBe(UNKNOWN_DEVICE);
    expect(describeDevice("")).toBe(UNKNOWN_DEVICE);
    expect(describeDevice(null)).toBe(UNKNOWN_DEVICE);
  });
});

describe("getSecurity", () => {
  it("lists live sessions (marking this one), clients that got a grant, passkeys and TOTP, without secrets", async () => {
    await db.insert(session).values([
      { id: "s-current", token: "tok-current-secret", userId: "u1", userAgent: CHROME_WINDOWS, ipAddress: "198.51.100.7", createdAt: ago(DAY), updatedAt: ago(HOUR), expiresAt: later(29 * DAY) },
      { id: "s-phone", token: "tok-phone-secret", userId: "u1", userAgent: SAFARI_IPHONE, createdAt: ago(2 * DAY), updatedAt: ago(2 * HOUR), expiresAt: later(28 * DAY) },
      { id: "s-expired", token: "tok-expired", userId: "u1", createdAt: ago(40 * DAY), updatedAt: ago(31 * DAY), expiresAt: ago(DAY) },
      { id: "s-overage", token: "tok-overage", userId: "u1", createdAt: ago(91 * DAY), updatedAt: ago(HOUR), expiresAt: later(29 * DAY) },
    ]);
    await client("claude-cimd", { cimd: true, name: "Claude" });
    await client("claude-code");
    await client("never-approved");
    await db.insert(oauthConsent).values({ id: "c1", clientId: "claude-cimd", userId: "u1", scopes: ["plania:read"], createdAt: ago(DAY) });
    await db.insert(oauthRefreshToken).values([
      { id: "r1", token: "refresh-secret-1", clientId: "claude-cimd", userId: "u1", scopes: ["offline_access"], createdAt: ago(3 * HOUR), expiresAt: later(DAY) },
      { id: "r2", token: "refresh-secret-2", clientId: "claude-code", userId: "u1", scopes: ["offline_access"], createdAt: ago(5 * DAY), expiresAt: ago(DAY) },
    ]);
    await db.insert(oauthAccessToken).values({ id: "a1", token: "access-secret", clientId: "claude-cimd", userId: "u1", scopes: ["plania:read"], createdAt: ago(HOUR) });
    await db.insert(passkey).values({
      id: "pk1",
      name: "iPhone",
      publicKey: "public-key",
      userId: "u1",
      credentialID: "cred-1",
      counter: 0,
      deviceType: "multiDevice",
      backedUp: true,
      createdAt: ago(DAY),
    });

    const s = await getSecurity(db, { userId: "u1", sessionId: "s-current" }, NOW);
    expect(s.sessions).toEqual([
      { id: "s-current", current: true, device: "Chrome · Windows", createdAt: ago(DAY), lastSeenAt: ago(HOUR), expiresAt: later(29 * DAY) },
      { id: "s-phone", current: false, device: "Safari · iOS", createdAt: ago(2 * DAY), lastSeenAt: ago(2 * HOUR), expiresAt: later(28 * DAY) },
    ]);
    expect(s.clients).toEqual([
      { clientId: "claude-cimd", name: "Claude", kind: "cimd", createdAt: ago(2 * DAY), lastUsedAt: ago(HOUR), connected: true },
      { clientId: "claude-code", name: null, kind: "registered", createdAt: ago(2 * DAY), lastUsedAt: ago(5 * DAY), connected: false },
    ]);
    expect(s.passkeys).toEqual([{ id: "pk1", name: "iPhone", createdAt: ago(DAY) }]);
    expect(s.twoFactor).toBe(false);

    const text = JSON.stringify(s) + JSON.stringify(securityPanelsProps(s));
    for (const secret of ["tok-current-secret", "refresh-secret", "access-secret", "198.51.100.7", "public-key", "owner@example.com"]) {
      expect(text).not.toContain(secret);
    }
    expect(securityPanelsProps(s).sessions.sessions[0].lastSeenAt).toBe(ago(HOUR).toISOString());
  });

  it("counts the other live sessions", async () => {
    await db.insert(session).values([
      { id: "a", token: "a", userId: "u1", expiresAt: later(DAY) },
      { id: "b", token: "b", userId: "u1", expiresAt: later(DAY) },
      { id: "c", token: "c", userId: "u1", expiresAt: ago(1) },
    ]);
    expect(await countOtherSessions(db, "u1", "a", NOW)).toBe(1);
  });
});

describe("revokeClient", () => {
  async function grant(clientId: string) {
    await db.insert(oauthConsent).values({ id: `consent-${clientId}`, clientId, userId: "u1", scopes: ["plania:read"] });
    await db.insert(oauthRefreshToken).values({ id: `r-${clientId}`, token: `r-${clientId}`, clientId, userId: "u1", scopes: ["offline_access"] });
    await db.insert(oauthAccessToken).values({ id: `a-${clientId}`, token: `a-${clientId}`, clientId, userId: "u1", scopes: ["plania:read"], refreshId: `r-${clientId}` });
  }

  it("takes a registered client's grant and its row", async () => {
    await client("dcr");
    await grant("dcr");
    expect(await revokeClient(db, "dcr")).toBe("registered");
    expect(await db.$count(oauthClient)).toBe(0);
    expect(await db.$count(oauthConsent)).toBe(0);
    expect(await db.$count(oauthRefreshToken)).toBe(0);
    expect(await db.$count(oauthAccessToken)).toBe(0);
  });

  it("takes a CIMD client's grant and leaves its cached metadata", async () => {
    await client("https://claude.ai/oauth/mcp-oauth-client-metadata", { cimd: true });
    await grant("https://claude.ai/oauth/mcp-oauth-client-metadata");
    await client("other");
    await grant("other");
    expect(await revokeClient(db, "https://claude.ai/oauth/mcp-oauth-client-metadata")).toBe("cimd");
    expect(await db.$count(oauthClient)).toBe(2);
    expect(await db.$count(oauthConsent)).toBe(1);
    expect(await db.$count(oauthRefreshToken)).toBe(1);
    expect(await db.$count(oauthAccessToken)).toBe(1);
  });

  it("answers null for an unknown client", async () => {
    expect(await revokeClient(db, "nope")).toBeNull();
  });
});

describe("pruneStaleOAuthClients", () => {
  it("deletes only registered clients older than a day with no consent and no tokens", async () => {
    await client("stale-old", { createdAt: ago(25 * HOUR) });
    await client("stale-new", { createdAt: ago(23 * HOUR) });
    await client("cimd-old", { cimd: true, createdAt: ago(30 * DAY) });
    await client("consented", { createdAt: ago(30 * DAY) });
    await db.insert(oauthConsent).values({ id: "k", clientId: "consented", userId: "u1", scopes: ["plania:read"] });
    await client("with-refresh", { createdAt: ago(30 * DAY) });
    await db.insert(oauthRefreshToken).values({ id: "r", token: "r", clientId: "with-refresh", userId: "u1", scopes: ["offline_access"] });
    await client("with-access", { createdAt: ago(30 * DAY) });
    await db.insert(oauthAccessToken).values({ id: "a", token: "a", clientId: "with-access", scopes: ["plania:read"] });

    expect(await pruneStaleOAuthClients(db, NOW)).toBe(1);
    const left = (await db.select({ id: oauthClient.clientId }).from(oauthClient)).map((r) => r.id).sort();
    expect(left).toEqual(["cimd-old", "consented", "stale-new", "with-access", "with-refresh"]);
  });
});
