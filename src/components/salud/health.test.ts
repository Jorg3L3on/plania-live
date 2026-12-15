import { describe, expect, it } from "vitest";
import {
  beatLabel,
  beatLine,
  byTightest,
  formatAmount,
  formatVital,
  pctLabel,
  rateVital,
  summarizeBeats,
  VITAL_NAMES,
  vitalRouteOf,
} from "@/lib/health-view";
import { VITAL_METRICS, VITAL_ROUTES } from "@/server/health";

const B = 5 * 60_000;
const NOW = Date.UTC(2026, 11, 15, 12, 2);
const LAST = Math.floor(NOW / B) * B;

describe("summarizeBeats", () => {
  it("has one tick per 5-minute bucket over 24 h, ending with the current bucket", () => {
    const s = summarizeBeats([], NOW, B);
    expect(s.total).toBe(288);
    expect(s.ticks).toHaveLength(288);
    expect(s.ticks.at(-1)?.at).toBe(LAST);
    expect(s.ticks[0].at).toBe(LAST - 287 * B);
    expect(s.beaten).toBe(0);
    expect(s.longestGapMin).toBe(24 * 60);
  });

  it("marks synced, silent and refused buckets and sums them", () => {
    const beats = [
      { bucket: new Date(LAST - 2 * B), syncs: 1, rejected: 0 },
      { bucket: new Date(LAST - B), syncs: 2, rejected: 1 },
      { bucket: new Date(LAST), syncs: 1, rejected: 0 },
      // Outside the window: ignored.
      { bucket: new Date(LAST - 400 * B), syncs: 9, rejected: 9 },
    ];
    const s = summarizeBeats(beats, NOW, B);
    expect(s.ticks.slice(-3).map((t) => t.state)).toEqual(["ok", "bad", "ok"]);
    expect(s.beaten).toBe(3);
    expect(s.syncs).toBe(4);
    expect(s.rejected).toBe(1);
    expect(s.longestGapMin).toBe(285 * 5);
  });

  it("says it in one line and in the chart's label", () => {
    expect(beatLine({ beaten: 287, total: 288, rejected: 1 })).toBe("287 de 288 latidos · 1 rechazado");
    expect(beatLine({ beaten: 288, total: 288, rejected: 0 })).toBe("288 de 288 latidos");
    expect(beatLine({ beaten: 2, total: 288, rejected: 3 })).toBe("2 de 288 latidos · 3 rechazados");
    const s = summarizeBeats([{ bucket: LAST, syncs: 1, rejected: 0 }], NOW, B);
    expect(beatLabel(s, 5)).toContain("1 de 288 franjas de 5 minutos con sync, ningún sync rechazado");
    expect(beatLabel(s, 5)).toContain("hueco más largo");
  });
});

describe("vitals", () => {
  it("uses the web.dev thresholds", () => {
    expect(rateVital("LCP", 2500)).toBe("good");
    expect(rateVital("LCP", 2600)).toBe("needs-improvement");
    expect(rateVital("LCP", 4100)).toBe("poor");
    expect(rateVital("CLS", 0.05)).toBe("good");
    expect(rateVital("INP", 600)).toBe("poor");
    expect(rateVital("TTFB", null)).toBeNull();
  });

  it("formats in Spanish", () => {
    expect(formatVital("LCP", 700)).toBe("700 ms");
    expect(formatVital("LCP", 1240)).toBe("1,2 s");
    expect(formatVital("CLS", 0.041)).toBe("0,04");
  });

  it("knows the same metrics as /api/vitals", () => {
    expect([...VITAL_NAMES]).toEqual([...VITAL_METRICS]);
  });

  it("maps paths to the route patterns /api/vitals accepts, never a slug", () => {
    expect(vitalRouteOf("/")).toBe("/");
    expect(vitalRouteOf("/ideas")).toBe("/ideas");
    expect(vitalRouteOf("/salud/")).toBe("/salud");
    expect(vitalRouteOf("/p/filmia")).toBe("/p/[slug]");
    expect(vitalRouteOf("/p/filmia/x")).toBeNull();
    expect(vitalRouteOf("/uso")).toBeNull();
    expect(vitalRouteOf(null)).toBeNull();
    for (const p of ["/", "/ideas", "/salud", "/login", "/consent", "/p/x"]) {
      expect(VITAL_ROUTES as readonly string[]).toContain(vitalRouteOf(p));
    }
  });
});

describe("free tiers", () => {
  it("puts the gauge closest to its limit first", () => {
    const rows = [
      { label: "a", used: 1, limit: 100 },
      { label: "b", used: 180, limit: 100 },
      { label: "c", used: 3, limit: 1000 },
    ];
    expect(byTightest(rows).map((r) => r.label)).toEqual(["b", "a", "c"]);
  });

  it("formats amounts and percentages", () => {
    expect(pctLabel(0.4)).toBe("<1 %");
    expect(pctLabel(180)).toBe("180 %");
    expect(formatAmount(31 * 1024 ** 2, "bytes")).toBe("31,0 MB");
    expect(formatAmount(19000, "al mes")).toBe("19.000 al mes");
  });
});
