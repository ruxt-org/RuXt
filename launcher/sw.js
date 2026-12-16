// Cache the complete Control Center together. Live service requests go directly to the helper.
const CACHE = "ruxt-center-v12";
const files = ["index.html", "center.css", "center.js", "catalog.js", "manifest.webmanifest",
  "icon-192.png", "icon-192.png?v=mark", "icon-512.png?v=mark", "offline-recovery.html",
  "recovery.js", "Start RuXt.command", "Start RuXt.bat"];
// Recovery kit: kept offline so RuXt can be repaired or reinstalled while it is down.
// Each is optional (a developer copy has no ruxt-app.zip), so one missing file never blocks the rest.
const optional = ["recovery/Repair RuXt.command", "recovery/Repair RuXt.bat", "recovery/ruxt-app.zip",
  "recovery/INSTALL-GUIDE.html", "recovery/README.txt"];
const shell = new Set([...files, ...optional].map(file => new URL(file, self.registration.scope).href));
const offlineFallback = new URL("offline-recovery.html", self.registration.scope).href;

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE)
    .then(cache => cache.addAll(files).then(() => Promise.all(optional.map(file => cache.add(file).catch(() => null)))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith("ruxt-center-") && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  let key = url.href;
  if (event.request.mode === "navigate") {
    url.search = "";
    if (url.href === self.registration.scope || url.href === new URL("index.html", self.registration.scope).href)
      key = new URL("index.html", self.registration.scope).href;
    event.respondWith(caches.open(CACHE).then(async cache => {
      const cached = await cache.match(key);
      if (cached) return cached;
      try {
        return await fetch(event.request);
      } catch (_) {
        // Redirect rather than answer in place: below the top level the page could not find its files.
        return (await cache.match(offlineFallback)) ? Response.redirect(offlineFallback) : Response.error();
      }
    }));
    return;
  }
  if (shell.has(key)) event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(key)) || fetch(event.request)));
});
