/**
 * Account-wide sign-in throttle. Better Auth already limits `/sign-in/email` to 5 tries per 15 minutes per IP,
 * but rotating addresses resets that. Light has exactly one account, so one counter covers it: after 5
 * consecutive failed password or two-factor attempts, password sign-in is locked for 1 minute, doubling with each
 * further failure up to 60 minutes. A successful sign-in resets it. Passkey sign-in never checks it.
 *
 * The row lives in `rate_limit` under one key. `count` is the number of consecutive failures and `last_request` the
 * time of the last one, so the lock's end is computed from the row (`lastFailureAt + lockLengthMs(failures)`).
 * Deleting the row can therefore only unlock, never lock: both cleanups (`pruneRateLimits` and Better Auth's own,
 * which drop rows idle for 24 h) remove it long after the longest lock (60 min) is over.
 */
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { rateLimit } from "@/db/schema";

export const SIGN_IN_THROTTLE_KEY = "signin:account";
/** The failure that starts the first lock. */
export const LOCK_AFTER_FAILURES = 5;
export const FIRST_LOCK_MS = 60_000;
export const MAX_LOCK_MS = 60 * 60_000;
/** Failures this old are forgotten (same horizon as the `rate_limit` cleanups). */
export const FORGET_FAILURES_AFTER_MS = 24 * 60 * 60_000;

export type ThrottleRow = { failures: number; lastFailureAt: number };
export type ThrottleDecision = { locked: false } | { locked: true; retryAfterS: number };

/** Lock length after `failures` consecutive failures: 0 below 5, then 1, 2, 4 … 60 minutes. */
export function lockLengthMs(failures: number): number {
  if (failures < LOCK_AFTER_FAILURES) return 0;
  return Math.min(MAX_LOCK_MS, FIRST_LOCK_MS * 2 ** (failures - LOCK_AFTER_FAILURES));
}

/** Whether password (and two-factor) sign-in is locked at `now`, and for how many more seconds. */
export function throttleDecision(row: ThrottleRow | null, now: number): ThrottleDecision {
  if (!row || now - row.lastFailureAt >= FORGET_FAILURES_AFTER_MS) return { locked: false };
  const until = row.lastFailureAt + lockLengthMs(row.failures);
  if (now >= until) return { locked: false };
  return { locked: true, retryAfterS: Math.max(1, Math.ceil((until - now) / 1000)) };
}

/** The row after one more failure at `now` (mirrors the SQL in `dbSignInThrottle`). */
export function afterFailure(row: ThrottleRow | null, now: number): ThrottleRow {
  const forgotten = !row || now - row.lastFailureAt >= FORGET_FAILURES_AFTER_MS;
  return { failures: forgotten ? 1 : row.failures + 1, lastFailureAt: now };
}

export interface SignInThrottleStore {
  read(): Promise<ThrottleRow | null>;
  /** Counts one failure atomically and returns the new row. */
  recordFailure(now: number): Promise<ThrottleRow>;
  reset(): Promise<void>;
}

/** For tests and for `buildAuth` without a database. */
export function memorySignInThrottle(): SignInThrottleStore {
  let row: ThrottleRow | null = null;
  return {
    async read() {
      return row;
    },
    async recordFailure(now) {
      row = afterFailure(row, now);
      return row;
    },
    async reset() {
      row = null;
    },
  };
}

/** The Postgres store: one row in `rate_limit`, one atomic upsert per failure. */
export function dbSignInThrottle(db: Db): SignInThrottleStore {
  return {
    async read() {
      const [row] = await db
        .select({ failures: rateLimit.count, lastFailureAt: rateLimit.lastRequest })
        .from(rateLimit)
        .where(eq(rateLimit.key, SIGN_IN_THROTTLE_KEY))
        .limit(1);
      return row ?? null;
    },
    async recordFailure(now) {
      const forgotten = sql`${rateLimit.lastRequest} <= ${now - FORGET_FAILURES_AFTER_MS}`;
      const [row] = await db
        .insert(rateLimit)
        .values({ id: randomUUID(), key: SIGN_IN_THROTTLE_KEY, count: 1, lastRequest: now })
        .onConflictDoUpdate({
          target: rateLimit.key,
          set: {
            count: sql`case when ${forgotten} then 1 else ${rateLimit.count} + 1 end`,
            lastRequest: now,
          },
        })
        .returning({ failures: rateLimit.count, lastFailureAt: rateLimit.lastRequest });
      return row;
    },
    async reset() {
      await db.delete(rateLimit).where(eq(rateLimit.key, SIGN_IN_THROTTLE_KEY));
    },
  };
}

/** Whole minutes for the UI and the audit log («Espera 2 min.»), at least 1. */
export function minutesFor(seconds: number): number {
  return Math.max(1, Math.ceil(seconds / 60));
}
