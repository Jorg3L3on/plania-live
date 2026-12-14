import { describe, expect, it } from "vitest";
import { clientIp, decide } from "./rate-limit";

const rule = { limit: 3, windowMs: 60_000 };

describe("decide", () => {
  it("allows up to the limit inside a window", () => {
    expect(decide({ count: 1, windowStart: 0 }, rule, 1_000)).toEqual({ ok: true });
    expect(decide({ count: 3, windowStart: 0 }, rule, 59_000)).toEqual({ ok: true });
  });

  it("refuses past the limit and says when the window ends", () => {
    expect(decide({ count: 4, windowStart: 0 }, rule, 15_000)).toEqual({ ok: false, retryAfterS: 45 });
    expect(decide({ count: 9, windowStart: 0 }, rule, 59_900)).toEqual({ ok: false, retryAfterS: 1 });
  });
});

describe("clientIp", () => {
  it("takes the first x-forwarded-for entry", () => {
    const r = new Request("https://x/api/sync", { headers: { "x-forwarded-for": "203.0.113.7, 10.0.0.1" } });
    expect(clientIp(r)).toBe("203.0.113.7");
  });

  it("falls back to x-real-ip, then unknown", () => {
    expect(clientIp(new Request("https://x", { headers: { "x-real-ip": "198.51.100.2" } }))).toBe("198.51.100.2");
    expect(clientIp(new Request("https://x"))).toBe("unknown");
  });
});
