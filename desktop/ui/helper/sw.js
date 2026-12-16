// RuXt Control Center app shell. A fetch handler is required before Chrome will offer install.
const CACHE = "ruxt-helper-v22";
const FILES = ["/", "/index.html", "/center.css", "/center.js", "/ai-logos.js", "/install.html", "/install.js", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png", "/ruxt-mark.svg", "/offline-recovery.html", "/recovery.js"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/status") || url.pathname.startsWith("/control") || url.pathname.startsWith("/start") || url.pathname.startsWith("/stop") || url.pathname.startsWith("/restart") || url.pathname.startsWith("/open-app")) return;
  event.respondWith(fetch(event.request).then((response) => {
    const copy = response.clone();
    caches.open(CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {});
    return response;
  // Offline: pages ask for versioned files (center.js?v=30) but the cache holds them without the
  // version, so match on the path alone. Only pages fall back to the app shell; a missing script or
  // style must not be answered with HTML.
  }).catch(() => caches.match(event.request).then((hit) => hit || caches.match(event.request, { ignoreSearch: true }))
    .then((hit) => hit || (event.request.mode === "navigate" ? caches.match("/index.html") : Response.error()))));
});
