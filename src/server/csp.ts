/**
 * The Content-Security-Policy for page requests (decision D3), built per request with a fresh nonce by
 * `src/proxy.ts`. Pure, so the directives are tested one by one. Next reads the nonce back out of the request's
 * `Content-Security-Policy` header and stamps its own scripts and styles with it
 * (node_modules/next/dist/docs/app/guides/content-security-policy.md).
 */

/** 16 random bytes, base64: unguessable and different for every request. */
export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

export type CspOptions = { nonce: string; dev: boolean };

export function cspDirectives({ nonce, dev }: CspOptions): [string, string[]][] {
  return [
    ["default-src", ["'self'"]],
    // React needs eval only in development (server error stacks in the browser).
    ["script-src", ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(dev ? ["'unsafe-eval'"] : [])]],
    // Next's dev overlay injects <style> elements without the nonce (its shadow DOM and its font), so development allows
    // inline styles. The nonce must go too: next to a nonce, browsers ignore 'unsafe-inline'. Production stays nonce-only.
    ["style-src", ["'self'", ...(dev ? ["'unsafe-inline'"] : [`'nonce-${nonce}'`])]],
    // The orbit map and the charts position things with inline `style` attributes; elements stay nonce-only.
    ["style-src-attr", ["'unsafe-inline'"]],
    ["img-src", ["'self'", "data:", "blob:"]],
    ["font-src", ["'self'"]],
    // Turbopack's HMR talks over a websocket in development only.
    ["connect-src", ["'self'", ...(dev ? ["ws:", "wss:"] : [])]],
    ["worker-src", ["'self'"]],
    ["manifest-src", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
    ["base-uri", ["'none'"]],
    // The OAuth consent goes on to claude.ai with a `window.location` navigation, not a form post, so 'self' is enough.
    ["form-action", ["'self'"]],
    ["object-src", ["'none'"]],
    ...(dev ? [] : ([["upgrade-insecure-requests", []]] as [string, string[]][])),
  ];
}

export function buildCsp(opts: CspOptions): string {
  return cspDirectives(opts)
    .map(([name, values]) => [name, ...values].join(" "))
    .join("; ");
}
