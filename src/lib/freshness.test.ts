import { describe, expect, it } from "vitest";
import { formatWhen, freshness, freshnessLabel, MAX_PROMISE_MS, nextBeatAt, relativeTime, STALE_AFTER_MS, staleAt } from "./freshness";

const last = new Date("2026-12-14T15:04:30Z");
const at = (ms: number) => last.getTime() + ms;

describe("freshness", () => {
  it("is never without a sync", () => {
    expect(freshness(null, Date.now())).toEqual({ kind: "never" });
    expect(freshness(undefined, Date.now())).toEqual({ kind: "never" });
    expect(freshness("not a date", Date.now())).toEqual({ kind: "never" });
  });

  it("counts whole minutes while fresh", () => {
    expect(freshness(last, at(0))).toEqual({ kind: "fresh", minutesAgo: 0 });
    expect(freshness(last, at(59_999))).toEqual({ kind: "fresh", minutesAgo: 0 });
    expect(freshness(last, at(60_000))).toEqual({ kind: "fresh", minutesAgo: 1 });
    expect(freshness(last.toISOString(), at(9 * 60_000 + 59_999))).toEqual({ kind: "fresh", minutesAgo: 9 });
  });

  it("turns stale at exactly 10 minutes without a sync", () => {
    expect(freshness(last, at(STALE_AFTER_MS - 1)).kind).toBe("fresh");
    expect(freshness(last, at(STALE_AFTER_MS))).toEqual({ kind: "stale", since: last });
    expect(freshness(last, at(3 * 60 * 60_000)).kind).toBe("stale");
  });

  it("with a busy promise (30 s), turns stale a minute after the promised beat", () => {
    const due = at(30_000);
    expect(staleAt(last, due)).toEqual(new Date(at(90_000)));
    expect(freshness(last, at(89_999), due).kind).toBe("fresh");
    expect(freshness(last, at(90_000), due)).toEqual({ kind: "stale", since: last });
  });

  it("with an idle promise (60 min), stays fresh past 10 minutes and turns stale five minutes after the promise", () => {
    const due = new Date(at(60 * 60_000));
    expect(freshness(last, at(30 * 60_000), due)).toEqual({ kind: "fresh", minutesAgo: 30 });
    expect(freshness(last, at(64 * 60_000 + 59_999), due).kind).toBe("fresh");
    expect(freshness(last, at(65 * 60_000), due.toISOString()).kind).toBe("stale");
  });

  it("falls back to 10 minutes without a promise, or with one before the sync itself", () => {
    expect(staleAt(last, null)).toEqual(new Date(at(STALE_AFTER_MS)));
    expect(staleAt(last, at(-1000))).toEqual(new Date(at(STALE_AFTER_MS)));
    expect(staleAt(null, at(30_000))).toBeNull();
  });

  it("stores the promise on Light's clock: the snapshot's own gap, never negative, at most two hours", () => {
    const now = new Date(at(0));
    // The Mac's clock runs 3 minutes ahead: only the gap counts.
    const snap = (gapMs: number) => ({ sent_at: new Date(at(180_000)).toISOString(), next_beat_by: new Date(at(180_000 + gapMs)).toISOString() });
    expect(nextBeatAt(snap(30_000), now)).toEqual(new Date(at(30_000)));
    expect(nextBeatAt(snap(-5_000), now)).toEqual(now);
    expect(nextBeatAt(snap(24 * 3_600_000), now)).toEqual(new Date(at(MAX_PROMISE_MS)));
  });

  it("treats a clock slightly behind the server as fresh, not negative", () => {
    expect(freshness(last, at(-5_000))).toEqual({ kind: "fresh", minutesAgo: 0 });
  });
});

describe("freshnessLabel", () => {
  it("writes the grey line while fresh", () => {
    expect(freshnessLabel({ kind: "fresh", minutesAgo: 0 })).toBe("Foto de Plania hace menos de 1 min");
    expect(freshnessLabel({ kind: "fresh", minutesAgo: 4 })).toBe("Foto de Plania hace 4 min");
  });

  it("writes the orange line with the time of the last sync", () => {
    expect(freshnessLabel({ kind: "stale", since: last }, "UTC")).toBe("Plania local sin conexión desde las 15:04");
    expect(freshnessLabel({ kind: "stale", since: last }, "America/Mexico_City")).toBe(
      "Plania local sin conexión desde las 09:04",
    );
  });
});

describe("formatWhen", () => {
  const now = new Date("2026-12-14T15:00:00Z");
  it("shows only the time for today", () => {
    expect(formatWhen(new Date("2026-12-14T09:05:00Z"), now, "UTC")).toBe("09:05");
  });
  it("adds the date for another day, and the year for another year", () => {
    expect(formatWhen(new Date("2026-12-12T09:05:00Z"), now, "UTC")).toBe("12 dic, 09:05");
    expect(formatWhen(new Date("2025-12-12T09:05:00Z"), now, "UTC")).toBe("12 dic 2025, 09:05");
  });
  it("uses the viewer's day, not UTC's", () => {
    // 23:30 in Mexico City on the 13th is 05:30 UTC on the 14th.
    expect(formatWhen(new Date("2026-12-14T05:30:00Z"), now, "America/Mexico_City")).toBe("13 dic, 23:30");
  });
});

describe("relativeTime", () => {
  const now = Date.parse("2026-12-14T15:00:00Z");
  it("reads in Spanish", () => {
    expect(relativeTime(new Date(now - 20_000), now)).toBe("ahora");
    expect(relativeTime(new Date(now + 60_000), now)).toBe("ahora");
    expect(relativeTime(new Date(now - 3 * 60_000), now)).toBe("hace 3 min");
    expect(relativeTime(new Date(now - 2 * 3_600_000), now)).toBe("hace 2 h");
    expect(relativeTime(new Date(now - 30 * 3_600_000), now)).toBe("hace 1 día");
    expect(relativeTime(new Date(now - 4 * 86_400_000), now)).toBe("hace 4 días");
  });
});
