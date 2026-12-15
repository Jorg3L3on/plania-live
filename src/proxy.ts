import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, createNonce } from "@/server/csp";

/**
 * Content-Security-Policy with a per-request nonce, on page requests only (Next 16 `proxy.ts` convention, which
 * replaced `middleware.ts`: node_modules/next/dist/docs/app/api-reference/file-conventions/proxy.md and
 * app/guides/content-security-policy.md). The policy goes on the request too, so Next finds the nonce while
 * rendering and stamps its own scripts and styles; `x-nonce` is there for any component that needs it.
 *
 * Proxy is not an auth layer here: every door checks its own key.
 */
export function proxy(request: NextRequest) {
  const nonce = createNonce();
  const csp = buildCsp({ nonce, dev: process.env.NODE_ENV === "development" });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      // Everything but the API (JSON doors), Next's static files and images, icons, the manifest, the service
      // worker, robots.txt and `.well-known` (OAuth discovery documents).
      source:
        "/((?!api/|api$|_next/static|_next/image|\\.well-known|favicon\\.ico|icon|apple-icon|icons/|manifest\\.webmanifest|sw\\.js|robots\\.txt).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
