/**
 * Email and password sign-in with the real Better Auth options on a memory adapter: the owner
 * script's user can sign in, nobody can sign up or reset, and a new password ends old sessions.
 */
import { memoryAdapter } from "better-auth/adapters/memory";
import { beforeEach, describe, expect, it } from "vitest";
import { authSchema } from "@/db/schema";
import { buildAuth, type Auth } from "@/lib/auth-options";
import { setOwnerPassword } from "./owner-account";

const ORIGIN = "http://localhost:3000";
const env = {
  BETTER_AUTH_URL: ORIGIN,
  BETTER_AUTH_SECRET: "test-secret-".padEnd(48, "x"),
  OWNER_EMAIL: "owner@example.com",
  NODE_ENV: "test",
} as NodeJS.ProcessEnv;

const PASSWORD = "correct horse battery";
let auth: Auth;

beforeEach(() => {
  auth = buildAuth(memoryAdapter(Object.fromEntries(Object.keys(authSchema).map((k) => [k, []]))), env);
});

const post = (path: string, body: unknown) =>
  auth.handler(
    new Request(`${ORIGIN}/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify(body),
    }),
  );

describe("setOwnerPassword", () => {
  it("creates the owner, who can then sign in with that password only", async () => {
    expect(await setOwnerPassword(auth, " Owner@Example.com ", PASSWORD)).toBe("created");

    const ok = await post("/sign-in/email", { email: "owner@example.com", password: PASSWORD });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("set-cookie")).toContain("better-auth.session_token=");

    const wrong = await post("/sign-in/email", { email: "owner@example.com", password: "not the password" });
    expect(wrong.status).toBe(401);
  });

  it("changes the password and ends the open sessions", async () => {
    await setOwnerPassword(auth, "owner@example.com", PASSWORD);
    const first = await post("/sign-in/email", { email: "owner@example.com", password: PASSWORD });
    const cookie = first.headers.get("set-cookie")!.split(";")[0];

    expect(await setOwnerPassword(auth, "owner@example.com", "a brand new password")).toBe("updated");

    const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
    expect(session).toBeNull();
    expect((await post("/sign-in/email", { email: "owner@example.com", password: PASSWORD })).status).toBe(401);
    expect((await post("/sign-in/email", { email: "owner@example.com", password: "a brand new password" })).status).toBe(200);
  });

  it("refuses short passwords and bad emails before writing anything", async () => {
    await expect(setOwnerPassword(auth, "owner@example.com", "short")).rejects.toThrow(/al menos 12/);
    await expect(setOwnerPassword(auth, "not-an-email", PASSWORD)).rejects.toThrow(/correo/);
    const ctx = await auth.$context;
    expect(await ctx.internalAdapter.findUserByEmail("owner@example.com")).toBeNull();
  });
});

describe("the web", () => {
  it("has no sign-up, password reset, email change or self-delete", async () => {
    for (const path of ["/sign-up/email", "/request-password-reset", "/reset-password", "/change-email", "/delete-user"]) {
      const res = await post(path, { email: "someone@example.com", password: PASSWORD, name: "x", newEmail: "x@example.com" });
      expect([403, 404], path).toContain(res.status);
    }
    const ctx = await auth.$context;
    expect(await ctx.internalAdapter.findUserByEmail("someone@example.com")).toBeNull();
  });

  it("has no GitHub sign-in", async () => {
    const res = await post("/sign-in/social", { provider: "github", callbackURL: "/" });
    expect(res.status).not.toBe(200);
  });
});
