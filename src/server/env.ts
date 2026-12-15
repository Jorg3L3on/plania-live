/**
 * Boot-time check of the environment (`src/instrumentation.ts`). Pure: takes the env, returns problems as a variable
 * name plus a reason code. It never returns or logs a value.
 */
import { parseOwnerEmail } from "./access";

export type EnvProblemReason =
  | "missing"
  | "not_postgres_url"
  | "too_short"
  | "not_https"
  | "not_email"
  | "vapid_partial"
  | "bad_vapid_subject";

export type EnvProblem = { variable: string; reason: EnvProblemReason };

/**
 * The rule for secrets: at least 32 characters. A 64-character hex string (32 random bytes, as `.env.example`
 * generates) passes, and so does any other string of 32 or more characters (e.g. base64 of 24+ bytes). We don't try
 * to measure entropy: the length floor catches empty, placeholder and obviously short values, which are the real
 * mistakes.
 */
export const SECRET_MIN_CHARS = 32;

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function checkSecret(env: NodeJS.ProcessEnv, name: string, required: boolean, out: EnvProblem[]) {
  const value = env[name];
  if (!value) {
    if (required) out.push({ variable: name, reason: "missing" });
    return;
  }
  if (value.trim().length < SECRET_MIN_CHARS) out.push({ variable: name, reason: "too_short" });
}

export function checkEnv(env: NodeJS.ProcessEnv): EnvProblem[] {
  const out: EnvProblem[] = [];
  const production = env.NODE_ENV === "production";

  const db = env.DATABASE_URL;
  if (!db) out.push({ variable: "DATABASE_URL", reason: "missing" });
  else {
    let ok = false;
    try {
      const url = new URL(db);
      ok = (url.protocol === "postgres:" || url.protocol === "postgresql:") && !!url.hostname;
    } catch {
      ok = false;
    }
    if (!ok) out.push({ variable: "DATABASE_URL", reason: "not_postgres_url" });
  }

  checkSecret(env, "PLANIA_LIGHT_SECRET", true, out);
  checkSecret(env, "PLANIA_LIGHT_SECRET_NEXT", false, out);
  checkSecret(env, "BETTER_AUTH_SECRET", true, out);

  const authUrl = env.BETTER_AUTH_URL;
  if (!authUrl) {
    if (production) out.push({ variable: "BETTER_AUTH_URL", reason: "missing" });
  } else {
    let ok = false;
    try {
      const url = new URL(authUrl);
      // http only outside production, or for a local address (e.g. `next start` on a laptop).
      ok = url.protocol === "https:" || (url.protocol === "http:" && (!production || LOCAL_HOSTS.has(url.hostname)));
    } catch {
      ok = false;
    }
    if (!ok) out.push({ variable: "BETTER_AUTH_URL", reason: "not_https" });
  }

  if (parseOwnerEmail(env.OWNER_EMAIL) === null) {
    out.push({ variable: "OWNER_EMAIL", reason: env.OWNER_EMAIL ? "not_email" : "missing" });
  }

  const vapid = ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"] as const;
  const set = vapid.filter((n) => !!env[n]?.trim());
  if (set.length > 0 && set.length < vapid.length) {
    for (const n of vapid) if (!env[n]?.trim()) out.push({ variable: n, reason: "vapid_partial" });
  } else if (set.length === vapid.length && !/^(mailto:|https:\/\/)/.test(env.VAPID_SUBJECT!.trim())) {
    out.push({ variable: "VAPID_SUBJECT", reason: "bad_vapid_subject" });
  }

  return out;
}

/** One line, names and codes only. */
export function describeEnvProblems(problems: EnvProblem[]): string {
  return problems.map((p) => `${p.variable} (${p.reason})`).join(", ");
}
