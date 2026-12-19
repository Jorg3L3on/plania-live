import { describe, expect, it } from "vitest";
import { checkEnv, describeEnvProblems } from "./env";

const GOOD = {
  NODE_ENV: "production",
  DATABASE_URL: "postgres://user:pw@ep-x.eu-central-1.aws.neon.tech/db?sslmode=require",
  PLANIA_LIGHT_SECRET: "a".repeat(64),
  BETTER_AUTH_SECRET: "Zm9vYmFyYmF6cXV4cXV1eGNvcmdlZ3JhdWx0",
  BETTER_AUTH_URL: "https://light.example.com",
  OWNER_EMAIL: "Owner@Example.com",
} as NodeJS.ProcessEnv;

const reasons = (env: NodeJS.ProcessEnv) => checkEnv(env).map((p) => `${p.variable}:${p.reason}`);

describe("checkEnv", () => {
  it("passes a good production environment", () => {
    expect(checkEnv(GOOD)).toEqual([]);
  });

  it("flags missing variables", () => {
    expect(reasons({ NODE_ENV: "production" } as NodeJS.ProcessEnv)).toEqual([
      "DATABASE_URL:missing",
      "PLANIA_LIGHT_SECRET:missing",
      "BETTER_AUTH_SECRET:missing",
      "BETTER_AUTH_URL:missing",
      "OWNER_EMAIL:missing",
    ]);
  });

  it("wants a postgres URL", () => {
    expect(reasons({ ...GOOD, DATABASE_URL: "mysql://x/y" })).toEqual(["DATABASE_URL:not_postgres_url"]);
    expect(reasons({ ...GOOD, DATABASE_URL: "nonsense" })).toEqual(["DATABASE_URL:not_postgres_url"]);
    expect(reasons({ ...GOOD, DATABASE_URL: "postgresql://localhost:5432/x" })).toEqual([]);
  });

  it("wants secrets of at least 32 characters, the next one too when set", () => {
    expect(reasons({ ...GOOD, PLANIA_LIGHT_SECRET: "short", BETTER_AUTH_SECRET: "x".repeat(31) })).toEqual([
      "PLANIA_LIGHT_SECRET:too_short",
      "BETTER_AUTH_SECRET:too_short",
    ]);
    expect(reasons({ ...GOOD, PLANIA_LIGHT_SECRET_NEXT: "tiny" })).toEqual(["PLANIA_LIGHT_SECRET_NEXT:too_short"]);
    expect(reasons({ ...GOOD, PLANIA_LIGHT_SECRET_NEXT: "b".repeat(64) })).toEqual([]);
  });

  it("wants https in production, allowing http for local addresses and in development", () => {
    expect(reasons({ ...GOOD, BETTER_AUTH_URL: "http://light.example.com" })).toEqual(["BETTER_AUTH_URL:not_https"]);
    expect(reasons({ ...GOOD, BETTER_AUTH_URL: "http://localhost:3000" })).toEqual([]);
    expect(reasons({ ...GOOD, BETTER_AUTH_URL: "http://127.0.0.1:3000" })).toEqual([]);
    expect(reasons({ ...GOOD, NODE_ENV: "development", BETTER_AUTH_URL: "http://light.lan:3000" })).toEqual([]);
    expect(reasons({ ...GOOD, BETTER_AUTH_URL: "ftp://light.example.com" })).toEqual(["BETTER_AUTH_URL:not_https"]);
  });

  it("wants an owner email", () => {
    expect(reasons({ ...GOOD, OWNER_EMAIL: "not-an-email" })).toEqual(["OWNER_EMAIL:not_email"]);
  });

  it("wants all three VAPID variables or none", () => {
    const vapid = { VAPID_PUBLIC_KEY: "pub", VAPID_PRIVATE_KEY: "priv", VAPID_SUBJECT: "mailto:o@example.com" };
    expect(reasons({ ...GOOD, ...vapid })).toEqual([]);
    expect(reasons({ ...GOOD, VAPID_PUBLIC_KEY: "pub" })).toEqual(["VAPID_PRIVATE_KEY:vapid_partial", "VAPID_SUBJECT:vapid_partial"]);
    expect(reasons({ ...GOOD, ...vapid, VAPID_SUBJECT: "owner@example.com" })).toEqual(["VAPID_SUBJECT:bad_vapid_subject"]);
  });

  it("never carries a value", () => {
    const secret = "CANARY7q-short";
    const text = describeEnvProblems(checkEnv({ ...GOOD, PLANIA_LIGHT_SECRET: secret, DATABASE_URL: `x${secret}` }));
    expect(text).toBe("DATABASE_URL (not_postgres_url), PLANIA_LIGHT_SECRET (too_short)");
    expect(text).not.toContain("CANARY7q");
  });
});
