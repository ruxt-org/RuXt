/* RuXt dashboard worker. Pages always load fresh from RuXt (network first, nothing else is cached),
   so the dashboard never shows stale files. Its one job: when RuXt doesn't answer at all (it's starting,
   restarting, or the computer just logged in), show RuXt's own "starting" page instead of the
   browser's "can't connect" error. That page starts RuXt through the helper and switches to the live
   dashboard as soon as it answers. It never navigates an open dashboard. */
const CACHE = "ruxt-dash-offline-v1";
const OFFLINE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request(OFFLINE, { cache: "reload" }))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("ruxt-") && key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.mode !== "navigate") return;
  if (new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(request).catch(async () => (await caches.match(OFFLINE)) || Response.error()));
});
