import { describe, expect, it } from "vitest";
import { securityHeaders } from "../../next.config";
import { buildCsp, createNonce, cspDirectives } from "./csp";

function parse(csp: string): Record<string, string[]> {
  return Object.fromEntries(
    csp.split(";").map((d) => {
      const [name, ...values] = d.trim().split(/\s+/);
      return [name, values];
    }),
  );
}

describe("Content-Security-Policy", () => {
  it("is strict in production", () => {
    const p = parse(buildCsp({ nonce: "abc", dev: false }));
    expect(p).toEqual({
      "default-src": ["'self'"],
      "script-src": ["'self'", "'nonce-abc'", "'strict-dynamic'"],
      "style-src": ["'self'", "'nonce-abc'"],
      "style-src-attr": ["'unsafe-inline'"],
      "img-src": ["'self'", "data:", "blob:"],
      "font-src": ["'self'"],
      "connect-src": ["'self'"],
      "worker-src": ["'self'"],
      "manifest-src": ["'self'"],
      "frame-ancestors": ["'none'"],
      "base-uri": ["'none'"],
      "form-action": ["'self'"],
      "object-src": ["'none'"],
      "upgrade-insecure-requests": [],
    });
  });

  it("adds only eval, inline styles for the dev overlay and the HMR websocket in development, and no upgrade", () => {
    const p = parse(buildCsp({ nonce: "abc", dev: true }));
    expect(p["script-src"]).toEqual(["'self'", "'nonce-abc'", "'strict-dynamic'", "'unsafe-eval'"]);
    expect(p["style-src"]).toEqual(["'self'", "'unsafe-inline'"]);
    expect(p["connect-src"]).toEqual(["'self'", "ws:", "wss:"]);
    expect(p["upgrade-insecure-requests"]).toBeUndefined();
    expect(cspDirectives({ nonce: "abc", dev: true })).toHaveLength(13);
  });

  it("never allows inline scripts without the nonce, nor inline styles in production", () => {
    for (const dev of [true, false]) {
      expect(parse(buildCsp({ nonce: "n", dev }))["script-src"]).not.toContain("'unsafe-inline'");
    }
    expect(parse(buildCsp({ nonce: "n", dev: false }))["style-src"]).not.toContain("'unsafe-inline'");
  });

  it("uses a fresh, unguessable nonce per call", () => {
    const nonces = new Set(Array.from({ length: 100 }, () => createNonce()));
    expect(nonces.size).toBe(100);
    for (const n of nonces) expect(n).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  });
});

describe("security headers", () => {
  it("sends the full list", () => {
    const h = Object.fromEntries(securityHeaders.map(({ key, value }) => [key, value]));
    expect(h).toMatchObject({
      "X-Robots-Tag": "noindex, nofollow",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Resource-Policy": "same-origin",
    });
    const pp = Object.fromEntries(h["Permissions-Policy"].split(", ").map((d) => d.split("=")));
    for (const f of [
      "camera",
      "microphone",
      "geolocation",
      "payment",
      "usb",
      "bluetooth",
      "serial",
      "hid",
      "midi",
      "accelerometer",
      "gyroscope",
      "magnetometer",
      "browsing-topics",
      "interest-cohort",
    ]) {
      expect(pp[f], f).toBe("()");
    }
    expect(pp["publickey-credentials-get"]).toBe("(self)");
    expect(pp["publickey-credentials-create"]).toBe("(self)");
    expect(pp.notifications).toBeUndefined();
  });
});
