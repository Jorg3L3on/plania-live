/**
 * Light's rules around Better Auth, with the real options on a memory adapter: cookie flags, closed endpoints,
 * the account-wide sign-in throttle, TOTP as a second step, passkeys and two-factor limited to the owner, the
 * 90-day session cap, the audit log (never with an email or a password) and sign-out's Clear-Site-Data.
 */
import { createHmac } from "node:crypto";
import { memoryAdapter } from "better-auth/adapters/memory";
import { beforeEach, describe, expect, it } from "vitest";
import { authSchema } from "@/db/schema";
import type { AuditKind } from "@/server/audit";
import { setOwnerPassword } from "@/server/owner-account";
import { withClearSiteData } from "@/server/security";
import { memorySignInThrottle } from "@/server/sign-in-throttle";
import { buildAuth, type Auth, type AuthDeps } from "./auth-options";

const ORIGIN = "http://localhost:3000";
const SECRET = "test-secret-".padEnd(48, "x");
const OWNER = "owner@example.com";
// Canaries: neither may ever show up in a response body, a header or an audit row.
const PASSWORD = "canary-password-7Hq2";
const WRONG = "canary-wrong-pass-9Zx4";

const envFor = (nodeEnv: string, owner = OWNER) =>
  ({ BETTER_AUTH_URL: ORIGIN, BETTER_AUTH_SECRET: SECRET, OWNER_EMAIL: owner, NODE_ENV: nodeEnv }) as unknown as NodeJS.ProcessEnv;

const emptyDb = () => Object.fromEntries(Object.keys(authSchema).map((k) => [k, []])) as Record<string, unknown[]>;

let clock: number;
let audits: { kind: AuditKind; detail: string | null }[];
let auth: Auth;
let db: Record<string, unknown[]>;

function build(nodeEnv = "test", overrides: Partial<AuthDeps> = {}, owner = OWNER) {
  return buildAuth(memoryAdapter(db), envFor(nodeEnv, owner), {
    throttle: memorySignInThrottle(),
    audit: async (kind, detail) => {
      audits.push({ kind, detail: detail ?? null });
    },
    now: () => clock,
    ...overrides,
  });
}

beforeEach(() => {
  clock = Date.now();
  audits = [];
  db = emptyDb();
  auth = build();
});

/** A tiny cookie jar: what a browser would send back. */
class Jar {
  private cookies = new Map<string, string>();
  take(res: Response) {
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(";");
      const name = pair.slice(0, pair.indexOf("=")).trim();
      const value = pair.slice(pair.indexOf("=") + 1).trim();
      const expired = attrs.some((a) => /^\s*max-age=0\s*$/i.test(a)) || value === "";
      if (expired) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return res;
  }
  has(name: string) {
    return this.cookies.has(name);
  }
  header() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }
}

function call(a: Auth, path: string, init: { method?: string; body?: unknown; jar?: Jar; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { origin: ORIGIN, ...init.headers };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  const cookie = init.jar?.header();
  if (cookie) headers.cookie = cookie;
  return a
    .handler(
      new Request(`${ORIGIN}/api/auth${path}`, {
        method: init.method ?? (init.body === undefined ? "GET" : "POST"),
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      }),
    )
    .then((res) => (init.jar ? init.jar.take(res) : res));
}

const signIn = (a: Auth, password: string, jar = new Jar(), email = OWNER) =>
  call(a, "/sign-in/email", { body: { email, password }, jar });

function expectNoCanaries(text: string) {
  for (const canary of [PASSWORD, WRONG, OWNER, "stranger@example.com"]) expect(text).not.toContain(canary);
}

async function responseText(res: Response) {
  return `${[...res.headers].map(([k, v]) => `${k}: ${v}`).join("\n")}\n${await res.clone().text()}`;
}

/** RFC 6238 code for the base32 secret in an otpauth:// URI. */
function totpFromUri(uri: string, at = Date.now()) {
  const secret = new URL(uri).searchParams.get("secret")!;
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of secret.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(ch).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const mac = createHmac("sha1", key).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

async function enableTotp(a: Auth, jar: Jar): Promise<string> {
  const enable = await call(a, "/two-factor/enable", { body: { password: PASSWORD }, jar });
  expect(enable.status, await enable.clone().text()).toBe(200);
  const { totpURI } = (await enable.json()) as { totpURI: string };
  const verify = await call(a, "/two-factor/verify-totp", { body: { code: totpFromUri(totpURI) }, jar });
  expect(verify.status, await verify.clone().text()).toBe(200);
  return totpURI;
}

describe("session cookies", () => {
  it("are HttpOnly, SameSite=Lax and Secure in production, the 5-minute cache cookie too", async () => {
    auth = build("production");
    await setOwnerPassword(auth, OWNER, PASSWORD);
    const res = await signIn(auth, PASSWORD);
    expect(res.status).toBe(200);
    const cookies = res.headers.getSetCookie();
    const token = cookies.find((c) => c.startsWith("__Secure-better-auth.session_token="));
    const cache = cookies.find((c) => c.startsWith("__Secure-better-auth.session_data="));
    for (const c of [token, cache]) {
      expect(c).toBeDefined();
      expect(c).toMatch(/;\s*HttpOnly/i);
      expect(c).toMatch(/;\s*SameSite=Lax/i);
      expect(c).toMatch(/;\s*Secure/i);
    }
    expect(cache).toMatch(/Max-Age=300\b/);
  });

  it("are not Secure in local development (plain http)", async () => {
    await setOwnerPassword(auth, OWNER, PASSWORD);
    const cookies = (await signIn(auth, PASSWORD)).headers.getSetCookie();
    const token = cookies.find((c) => c.startsWith("better-auth.session_token="));
    expect(token).toMatch(/HttpOnly/i);
    expect(token).not.toMatch(/;\s*Secure/i);
  });
});

describe("closed doors", () => {
  it("keeps sign-up, reset, email change, self-delete and the session-JWT /token off", async () => {
    for (const path of ["/sign-up/email", "/request-password-reset", "/reset-password", "/change-email", "/delete-user"]) {
      const res = await call(auth, path, { body: { email: "someone@example.com", password: PASSWORD, name: "x", newEmail: "x@example.com" } });
      expect([403, 404], path).toContain(res.status);
    }
    expect([403, 404]).toContain((await call(auth, "/token")).status);
    const ctx = await auth.$context;
    expect(await ctx.internalAdapter.findUserByEmail("someone@example.com")).toBeNull();
  });

  it("lets no passkey or two-factor endpoint create a user or a session without one", async () => {
    const register = await call(auth, "/passkey/generate-register-options");
    expect(register.status).toBe(401);
    const verifyRegistration = await call(auth, "/passkey/verify-registration", {
      body: { response: { id: "x", rawId: "x", type: "public-key", response: {} }, name: "x" },
    });
    expect(verifyRegistration.status).toBe(401);
    const verifyAuthentication = await call(auth, "/passkey/verify-authentication", {
      body: { response: { id: "x", rawId: "x", type: "public-key", response: {} } },
    });
    expect(verifyAuthentication.status).toBeGreaterThanOrEqual(400);
    for (const path of ["/two-factor/enable", "/two-factor/verify-totp", "/two-factor/verify-backup-code"]) {
      const res = await call(auth, path, { body: { password: PASSWORD, code: "123456" } });
      expect(res.status, path).toBeGreaterThanOrEqual(400);
      expect(res.headers.getSetCookie().some((c) => /session_token=[^;]+/.test(c)), path).toBe(false);
    }
    expect(db.user).toHaveLength(0);
    expect(db.session).toHaveLength(0);
  });

  it("refuses passkey registration and TOTP setup to a signed-in user who is not the owner", async () => {
    await setOwnerPassword(auth, "stranger@example.com", PASSWORD);
    const jar = new Jar();
    expect((await signIn(auth, PASSWORD, jar, "stranger@example.com")).status).toBe(200);
    expect((await call(auth, "/passkey/generate-register-options", { jar })).status).toBe(403);
    expect((await call(auth, "/two-factor/enable", { body: { password: PASSWORD }, jar })).status).toBe(403);
  });

  it("never finishes a two-factor sign-in for a user who is not the owner", async () => {
    // The stranger got TOTP while they were the owner (OWNER_EMAIL changed since): same database, old instance.
    const before = build("test", {}, "stranger@example.com");
    await setOwnerPassword(before, "stranger@example.com", PASSWORD);
    const setup = new Jar();
    await signIn(before, PASSWORD, setup, "stranger@example.com");
    const uri = await enableTotp(before, setup);

    const jar = new Jar();
    const first = await signIn(auth, PASSWORD, jar, "stranger@example.com");
    expect(await first.json()).toMatchObject({ twoFactorRedirect: true });
    const code = await call(auth, "/two-factor/verify-totp", { body: { code: totpFromUri(uri) }, jar });
    // The code is right; the session hook refuses to create the session.
    expect(code.status).toBe(500);
    expect(await code.json()).toMatchObject({ code: "FAILED_TO_CREATE_SESSION" });
    expect(jar.has("better-auth.session_token")).toBe(false);
  });
});

describe("account-wide sign-in throttle", () => {
  beforeEach(async () => {
    await setOwnerPassword(auth, OWNER, PASSWORD);
  });

  it("locks password sign-in after 5 failures, before checking the password, and says for how long", async () => {
    for (let i = 1; i <= 5; i++) {
      const res = await signIn(auth, WRONG);
      expect(res.status, `try ${i}`).toBe(401);
      expectNoCanaries(await responseText(res));
    }
    expect(audits.filter((a) => a.kind === "sign_in_failed")).toHaveLength(5);
    expect(audits).toContainEqual({ kind: "sign_in_locked", detail: "1" });

    // The right password is refused too while locked: the answer says nothing about it.
    const locked = await signIn(auth, PASSWORD);
    expect(locked.status).toBe(429);
    expect(locked.headers.get("retry-after")).toBe("60");
    expect(locked.headers.getSetCookie()).toHaveLength(0);
    const text = await responseText(locked);
    expectNoCanaries(text);
    expect(await signIn(auth, WRONG).then((r) => r.text())).toBe(await locked.clone().text());

    clock += 61_000;
    const ok = await signIn(auth, PASSWORD);
    expect(ok.status).toBe(200);
    expect(audits.at(-1)).toEqual({ kind: "sign_in", detail: "password" });

    // A success resets the count: 4 more failures don't lock.
    for (let i = 0; i < 4; i++) await signIn(auth, WRONG);
    expect((await signIn(auth, PASSWORD)).status).toBe(200);
  });

  it("doubles the lock with each further failure, up to an hour", async () => {
    for (let i = 0; i < 5; i++) await signIn(auth, WRONG);
    clock += 61_000;
    await signIn(auth, WRONG); // 6th: 2 min
    expect(audits.at(-1)).toEqual({ kind: "sign_in_locked", detail: "2" });
    const res = await signIn(auth, PASSWORD);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("120");
  });

  it("counts failures from any address and for any email, and never writes them to the audit log", async () => {
    for (let i = 0; i < 5; i++) {
      await call(auth, "/sign-in/email", {
        body: { email: i % 2 ? OWNER : "nobody@example.com", password: WRONG },
        headers: { "x-forwarded-for": `203.0.113.${i}` },
      });
    }
    expect((await signIn(auth, PASSWORD)).status).toBe(429);
    for (const row of audits) expectNoCanaries(`${row.kind} ${row.detail}`);
  });

  it("does not apply to passkey sign-in", async () => {
    for (let i = 0; i < 5; i++) await signIn(auth, WRONG);
    const options = await call(auth, "/passkey/generate-authenticate-options");
    expect(options.status).toBe(200);
  });
});

describe("TOTP as the second step", () => {
  it("asks for the code after the password, counts wrong codes and signs in with the right one", async () => {
    await setOwnerPassword(auth, OWNER, PASSWORD);
    const setup = new Jar();
    await signIn(auth, PASSWORD, setup);
    const uri = await enableTotp(auth, setup);
    expect(audits.map((a) => a.kind)).toContain("two_factor_on");
    expect(uri.startsWith("otpauth://totp/Plania%20Light")).toBe(true);

    const jar = new Jar();
    const first = await signIn(auth, PASSWORD, jar);
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ twoFactorRedirect: true });
    expect(jar.has("better-auth.session_token")).toBe(false);
    expect(jar.has("better-auth.two_factor")).toBe(true);
    // The right password alone is neither a success nor a failure.
    expect(audits.filter((a) => a.kind === "sign_in")).toHaveLength(1); // the setup sign-in

    const wrong = await call(auth, "/two-factor/verify-totp", { body: { code: "000000" }, jar });
    expect(wrong.status).toBe(401);
    expect(audits.at(-1)).toEqual({ kind: "sign_in_failed", detail: "totp" });

    const right = await call(auth, "/two-factor/verify-totp", { body: { code: totpFromUri(uri), trustDevice: true }, jar });
    expect(right.status, await right.clone().text()).toBe(200);
    expect(jar.has("better-auth.session_token")).toBe(true);
    // «Trust this device» is stripped: the next sign-in asks again.
    expect(jar.has("better-auth.trust_device")).toBe(false);
    expect(audits.at(-1)).toEqual({ kind: "sign_in", detail: "password+totp" });

    const disable = await call(auth, "/two-factor/disable", { body: { password: PASSWORD }, jar });
    expect(disable.status).toBe(200);
    expect(audits.at(-1)).toEqual({ kind: "two_factor_off", detail: null });
    for (const row of audits) expectNoCanaries(`${row.kind} ${row.detail}`);
  });

  it("refuses the code step while the account is locked", async () => {
    await setOwnerPassword(auth, OWNER, PASSWORD);
    const setup = new Jar();
    await signIn(auth, PASSWORD, setup);
    const uri = await enableTotp(auth, setup);
    const jar = new Jar();
    await signIn(auth, PASSWORD, jar);
    for (let i = 0; i < 5; i++) await signIn(auth, WRONG);
    const res = await call(auth, "/two-factor/verify-totp", { body: { code: totpFromUri(uri) }, jar });
    expect(res.status).toBe(429);
    expect(jar.has("better-auth.session_token")).toBe(false);
  });
});

describe("90-day cap", () => {
  it("ends an over-age session at the endpoints that change something", async () => {
    await setOwnerPassword(auth, OWNER, PASSWORD);
    const jar = new Jar();
    await signIn(auth, PASSWORD, jar);
    clock += 91 * 24 * 60 * 60 * 1000;
    const res = await call(auth, "/two-factor/enable", { body: { password: PASSWORD }, jar });
    expect(res.status).toBe(401);
    expect(db.session).toHaveLength(0);
  });
});

describe("sign-out", () => {
  it("is audited and, through the route wrapper, clears the site's cache and storage", async () => {
    await setOwnerPassword(auth, OWNER, PASSWORD);
    const jar = new Jar();
    await signIn(auth, PASSWORD, jar);
    const request = new Request(`${ORIGIN}/api/auth/sign-out`, {
      method: "POST",
      headers: { origin: ORIGIN, cookie: jar.header(), "content-type": "application/json" },
      body: "{}",
    });
    const res = withClearSiteData(await auth.handler(request.clone()), request);
    expect(res.status).toBe(200);
    expect(res.headers.get("clear-site-data")).toBe('"cache", "storage"');
    // Better Auth's own cookie clearing is still there.
    expect(res.headers.getSetCookie().some((c) => c.startsWith("better-auth.session_token=;") || /session_token=;/.test(c))).toBe(true);
    expect(audits.at(-1)).toEqual({ kind: "sign_out", detail: null });

    const other = withClearSiteData(new Response("{}"), new Request(`${ORIGIN}/api/auth/sign-in/email`, { method: "POST" }));
    expect(other.headers.get("clear-site-data")).toBeNull();
  });
});
