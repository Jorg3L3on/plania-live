import type { NextConfig } from "next";

/**
 * Sent on every response. The Content-Security-Policy is not here: it needs a per-request nonce, so `src/proxy.ts`
 * sets it on page requests.
 *
 * `Cross-Origin-Resource-Policy: same-origin` only binds browsers loading a resource cross-origin (an <img>, a
 * `no-cors` fetch). Claude's servers fetch `/.well-known/*`, `/api/auth/*` and `/api/mcp` server to server, where
 * CORP does not apply, so the OAuth and MCP doors keep working.
 */
export const securityHeaders = [
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  {
    key: "Permissions-Policy",
    // Passkeys stay allowed for this origin; notifications are not a Permissions-Policy feature and stay untouched.
    value: [
      "camera=()",
      "microphone=()",
      "geolocation=()",
      "payment=()",
      "usb=()",
      "bluetooth=()",
      "serial=()",
      "hid=()",
      "midi=()",
      "accelerometer=()",
      "gyroscope=()",
      "magnetometer=()",
      "browsing-topics=()",
      "interest-cohort=()",
      "publickey-credentials-get=(self)",
      "publickey-credentials-create=(self)",
    ].join(", "),
  },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // The dev badge styles itself with an inline <style>, which the nonce CSP rightly blocks: off, not loosened.
  devIndicators: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // «Uso» became part of Salud; old links and bookmarks land there.
  async redirects() {
    return [{ source: "/uso", destination: "/salud", permanent: true }];
  },
};

export default nextConfig;
