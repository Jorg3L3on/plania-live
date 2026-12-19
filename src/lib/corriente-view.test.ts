import { describe, expect, it } from "vitest";
import { clockDate, pagerMarks, photoAge, ringOf, runsOverflow, stripOf, tickOf } from "./corriente-view";

describe("ringOf", () => {
  it("counts every event and arcs over the share of hours that had any", () => {
    const hours = Array<number>(24).fill(0);
    hours[3] = 2;
    hours[10] = 5;
    hours[11] = 1;
    expect(ringOf(hours)).toEqual({ total: 8, activeHours: 3, fraction: 3 / 24 });
  });
  it("is empty without events", () => {
    expect(ringOf(Array<number>(24).fill(0))).toEqual({ total: 0, activeHours: 0, fraction: 0 });
    expect(ringOf([]).fraction).toBe(0);
  });
});

describe("stripOf", () => {
  it("folds 24 hours into 12 two-hour bars and marks the busiest", () => {
    const hours = Array<number>(24).fill(0);
    hours[0] = 1;
    hours[10] = 3;
    hours[11] = 1;
    const strip = stripOf(hours);
    expect(strip.bars).toHaveLength(12);
    expect(strip.total).toBe(5);
    expect(strip.peak).toBe(5);
    expect(strip.bars[5]).toEqual({ value: 4, height: 100, opacity: 1, peak: true });
    expect(strip.bars[0]).toMatchObject({ value: 1, height: 25, peak: false });
    expect(strip.bars[0]!.opacity).toBeLessThan(1);
    expect(strip.bars[1]).toEqual({ value: 0, height: 10, opacity: 1, peak: false });
  });
  it("keeps the latest bar on a tie and a floor for small ones", () => {
    const hours = Array<number>(24).fill(0);
    hours[2] = 50;
    hours[20] = 50;
    hours[22] = 1;
    const strip = stripOf(hours);
    expect(strip.peak).toBe(10);
    expect(strip.bars[11]!.height).toBe(18);
  });
  it("has no peak on a quiet day", () => {
    expect(stripOf(Array<number>(24).fill(0)).peak).toBeNull();
  });
});

describe("tickOf", () => {
  it("prefers what waits on the owner, then an agent, then work", () => {
    expect(tickOf({ count: 2, agent: {}, you: [{}] })).toBe("you");
    expect(tickOf({ count: 1, agent: {}, you: [] })).toBe("on");
    expect(tickOf({ count: 3, agent: null, you: [] })).toBe("dim");
    expect(tickOf({ count: 0, agent: null, you: [] })).toBe("");
  });
});

describe("pagerMarks", () => {
  it("shows no pager for one thing and caps the marks", () => {
    expect(pagerMarks(0)).toBe(0);
    expect(pagerMarks(1)).toBe(0);
    expect(pagerMarks(2)).toBe(2);
    expect(pagerMarks(40)).toBe(6);
  });
});

describe("clockDate", () => {
  it("writes the short weekday, day and month in Spanish", () => {
    expect(clockDate(Date.UTC(2026, 11, 18, 12), "UTC")).toBe("Vie, 18 dic");
  });
});

describe("photoAge", () => {
  const NOW = Date.UTC(2026, 11, 18, 12);
  it("says how old the photo is", () => {
    expect(photoAge(NOW - 2 * 60_000, NOW)).toBe("foto de hace 2 min");
    expect(photoAge(NOW - 5_000, NOW)).toBe("foto de ahora mismo");
    expect(photoAge(null, NOW)).toBeNull();
  });
});

describe("runsOverflow", () => {
  it("names one more run and counts the rest", () => {
    expect(runsOverflow([])).toBeNull();
    expect(runsOverflow([{ agent: "Leo", task_key: "LT-15" }])).toBe("y Leo en LT-15");
    expect(
      runsOverflow([
        { agent: "Leo", task_key: "LT-15" },
        { agent: "Noa", task_key: "LT-17" },
      ]),
    ).toBe("y 2 más");
  });
});
