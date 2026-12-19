/* Plania Light service worker. Plain JS, no build step.
 *
 * It keeps ONLY the empty shell on the device: hashed files under /_next/static/, the icons, the manifest and the
 * offline page. Never HTML, never RSC payloads, never /api/: those go to the network untouched, so nothing behind
 * the session is ever stored here. A failed navigation answers with the cached /offline.html.
 * Bump VERSION when the shell list changes; old caches are deleted on activate.
 */
const VERSION = "light-shell-v2";
const SHELL = [
  "/offline.html",
  "/offline.css",
  "/manifest.webmanifest",
  "/icons/icon.svg",
  "/icons/icon-waiting.svg",
  "/icons/icon-192.png",
  "/icons/badge-96.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: "reload", credentials: "omit" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Static files whose URL changes when their content does: cache first. */
function isHashedStatic(url) {
  return url.pathname.startsWith("/_next/static/");
}

/** Shell files with stable URLs: served from the cache, refreshed in the background. */
function isShell(url) {
  return url.pathname.startsWith("/icons/") || SHELL.includes(url.pathname);
}

function isRsc(request, url) {
  return request.headers.get("RSC") === "1" || url.searchParams.has("_rsc");
}

async function cacheFirst(request) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok && res.type === "basic") cache.put(request, res.clone());
  return res;
}

async function staleWhileRevalidate(event, request) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(request, { ignoreSearch: true });
  const update = fetch(request)
    .then((res) => {
      if (res.ok && res.type === "basic") return cache.put(request, res.clone()).then(() => res);
      return res;
    })
    .catch(() => hit);
  if (hit) {
    event.waitUntil(update.then(() => undefined));
    return hit;
  }
  return update;
}

async function navigate(request) {
  try {
    return await fetch(request);
  } catch {
    const offline = await caches.match("/offline.html");
    return offline || new Response("Sin conexión.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // The doors and anything carrying data: straight to the network, never stored.
  if (url.pathname === "/api" || url.pathname.startsWith("/api/") || isRsc(request, url)) return;

  if (request.mode === "navigate") {
    event.respondWith(navigate(request));
    return;
  }
  if (isHashedStatic(url)) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (isShell(url)) {
    event.respondWith(staleWhileRevalidate(event, request));
  }
  // Everything else: untouched.
});

// ---------------------------------------------------------------------------
// Push: `{ title, body, url, count }` (src/server/push.ts). A discreet device only ever gets «Algo te espera».
// ---------------------------------------------------------------------------

/** A same-origin path, or "/". Never a URL to another site. */
function safePath(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  try {
    const url = new URL(value, self.location.origin);
    return url.origin === self.location.origin ? url.pathname + url.search + url.hash : "/";
  } catch {
    return "/";
  }
}

function setBadge(count) {
  const nav = self.navigator;
  if (!nav || typeof nav.setAppBadge !== "function") return Promise.resolve();
  const p = count > 0 ? nav.setAppBadge(count) : nav.clearAppBadge ? nav.clearAppBadge() : nav.setAppBadge(0);
  return Promise.resolve(p).catch(() => undefined);
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" && data.title ? data.title.slice(0, 120) : "Algo te espera";
  const body = typeof data.body === "string" ? data.body.slice(0, 240) : "Abre Light para verlo.";
  const url = safePath(data.url);
  const count = Number.isInteger(data.count) && data.count >= 0 ? data.count : 0;
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, {
        body,
        icon: "/icons/icon-192.png",
        badge: "/icons/badge-96.png",
        tag: "te-toca",
        renotify: true,
        data: { url },
      }),
      setBadge(count),
    ]),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = safePath(event.notification.data && event.notification.data.url);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const mine = windows.find((c) => new URL(c.url).origin === self.location.origin);
      if (mine) {
        const focused = await mine.focus().catch(() => mine);
        try {
          if ("navigate" in focused) {
            await focused.navigate(url);
            return;
          }
        } catch {
          // An uncontrolled window can't be navigated from here: open one instead.
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});

// On sign-out the page asks for everything to go, shell included.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "sign-out") {
    event.waitUntil(caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))));
  }
});
