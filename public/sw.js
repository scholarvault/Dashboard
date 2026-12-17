/*
 * ScholarVault's service worker (16 Dec 2026). Small on purpose:
 *   pages      the network; offline, /offline.html (it reloads itself when the connection is back)
 *   /assets/*  cache first (Vite gives every build new file names, so a cached file never goes stale)
 *   /api/*     never cached: data is always live
 *   push       shows the notification; a tap opens (or focuses) the page it points to
 * Registered by src/app/install/pwa.ts in production builds only.
 */
const VERSION = "sv-2026-12-17a";
const SHELL = `${VERSION}-shell`;
const ASSETS = `${VERSION}-assets`;
const PRECACHE = ["/offline.html", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/favicon-32.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (e) => {
  if (e.data === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return;

  // App pages: the network; offline, a clear "You're offline" page (a half-loaded app, without its data, is worse).
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req).catch(async () => {
        // Cloudflare serves /offline.html through a redirect to /offline; a redirected response can't answer a page
        // visit, so the cached copy goes out as a fresh one.
        const hit = await caches.match("/offline.html");
        return hit ? new Response(await hit.blob(), { headers: { "Content-Type": "text/html; charset=utf-8" } }) : Response.error();
      }),
    );
    return;
  }

  // Built files and icons: cache first.
  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/fonts/")) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            // A file from an older build is gone after a deploy, and the host answers with the app's page (HTML)
            // instead. Never keep that, and say "not found", so the app can reload into the new build (17 Dec 2026).
            const html = (res.headers.get("Content-Type") || "").includes("text/html");
            if (html && /\.(js|mjs|css)$/.test(url.pathname)) return new Response("Not found", { status: 404 });
            if (res.ok && !html) {
              const copy = res.clone();
              caches.open(ASSETS).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});

// Push (when the server sends one): title, body, url, tag. A tap opens the page.
self.addEventListener("push", (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { body: e.data ? e.data.text() : "" };
  }
  const title = d.title || "ScholarVault";
  e.waitUntil(
    Promise.all([
      self.registration.showNotification(title, {
        body: d.body || "",
        icon: "/icons/icon-192.png",
        badge: "/icons/favicon-48.png",
        tag: d.tag || undefined,
        data: { url: d.url || "/research/inbox" },
      }),
      typeof d.unread === "number" && self.navigator.setAppBadge ? self.navigator.setAppBadge(d.unread).catch(() => {}) : null,
    ]),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const target = new URL((e.notification.data && e.notification.data.url) || "/", location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ("focus" in c) {
          c.navigate(target).catch(() => {});
          return c.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
