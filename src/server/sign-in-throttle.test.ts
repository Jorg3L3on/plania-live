import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { rateLimit } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { pruneRateLimits } from "./rate-limit";
import {
  afterFailure,
  dbSignInThrottle,
  FORGET_FAILURES_AFTER_MS,
  lockLengthMs,
  memorySignInThrottle,
  minutesFor,
  SIGN_IN_THROTTLE_KEY,
  throttleDecision,
} from "./sign-in-throttle";

const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 15, 12, 0, 0);

describe("lockLengthMs", () => {
  it("is free for 4 failures, then 1, 2, 4 … minutes, capped at an hour", () => {
    expect([0, 1, 4].map(lockLengthMs)).toEqual([0, 0, 0]);
    expect([5, 6, 7, 8, 9, 10].map((n) => lockLengthMs(n) / MIN)).toEqual([1, 2, 4, 8, 16, 32]);
    expect(lockLengthMs(11) / MIN).toBe(60);
    expect(lockLengthMs(500) / MIN).toBe(60);
  });
});

describe("throttleDecision", () => {
  it("is open without a row, below 5 failures and once the lock has passed", () => {
    expect(throttleDecision(null, T0)).toEqual({ locked: false });
    expect(throttleDecision({ failures: 4, lastFailureAt: T0 }, T0)).toEqual({ locked: false });
    expect(throttleDecision({ failures: 5, lastFailureAt: T0 }, T0 + MIN)).toEqual({ locked: false });
  });

  it("is locked until the last failure plus the lock, with whole seconds to wait", () => {
    expect(throttleDecision({ failures: 5, lastFailureAt: T0 }, T0)).toEqual({ locked: true, retryAfterS: 60 });
    expect(throttleDecision({ failures: 6, lastFailureAt: T0 }, T0 + 500)).toEqual({ locked: true, retryAfterS: 120 });
    expect(throttleDecision({ failures: 5, lastFailureAt: T0 }, T0 + MIN - 1)).toEqual({ locked: true, retryAfterS: 1 });
  });

  it("forgets failures after a day", () => {
    expect(afterFailure({ failures: 9, lastFailureAt: T0 }, T0 + FORGET_FAILURES_AFTER_MS)).toEqual({
      failures: 1,
      lastFailureAt: T0 + FORGET_FAILURES_AFTER_MS,
    });
    expect(afterFailure({ failures: 9, lastFailureAt: T0 }, T0 + 1)).toEqual({ failures: 10, lastFailureAt: T0 + 1 });
  });

  it("rounds minutes up for the message and the audit detail", () => {
    expect([1, 60, 61, 3600].map(minutesFor)).toEqual([1, 1, 2, 60]);
  });
});

describe("memorySignInThrottle", () => {
  it("counts and resets", async () => {
    const store = memorySignInThrottle();
    for (let i = 0; i < 5; i++) await store.recordFailure(T0);
    expect(await store.read()).toEqual({ failures: 5, lastFailureAt: T0 });
    await store.reset();
    expect(await store.read()).toBeNull();
  });
});

describe("dbSignInThrottle (Postgres)", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(async () => {
    ({ db, close } = await createTestDb());
  });
  afterAll(() => close());
  beforeEach(async () => {
    await db.delete(rateLimit);
  });

  it("keeps one row for the account, counting failures atomically and resetting on success", async () => {
    const store = dbSignInThrottle(db);
    expect(await store.read()).toBeNull();
    const rows = await Promise.all(Array.from({ length: 5 }, () => store.recordFailure(T0)));
    expect(rows.map((r) => r.failures).sort()).toEqual([1, 2, 3, 4, 5]);
    expect(await store.read()).toEqual({ failures: 5, lastFailureAt: T0 });
    expect(await db.$count(rateLimit, eq(rateLimit.key, SIGN_IN_THROTTLE_KEY))).toBe(1);
    expect(throttleDecision(await store.read(), T0).locked).toBe(true);

    await store.reset();
    expect(await store.read()).toBeNull();
  });

  it("starts over after a day without failures", async () => {
    const store = dbSignInThrottle(db);
    for (let i = 0; i < 7; i++) await store.recordFailure(T0);
    expect((await store.recordFailure(T0 + FORGET_FAILURES_AFTER_MS)).failures).toBe(1);
  });

  it("can only be unlocked by the rate_limit cleanup, never locked", async () => {
    const store = dbSignInThrottle(db);
    for (let i = 0; i < 11; i++) await store.recordFailure(T0);
    // While the longest lock (60 min) lasts, the cleanup leaves the row alone.
    await pruneRateLimits(db, T0 + 60 * MIN);
    expect(throttleDecision(await store.read(), T0 + 59 * MIN).locked).toBe(true);
    // By the time the cleanup may delete it, the lock is long over; deleting it changes nothing.
    const later = T0 + FORGET_FAILURES_AFTER_MS + 1;
    expect(throttleDecision(await store.read(), later).locked).toBe(false);
    await pruneRateLimits(db, later);
    expect(await store.read()).toBeNull();
    expect(throttleDecision(await store.read(), later).locked).toBe(false);
  });
});
