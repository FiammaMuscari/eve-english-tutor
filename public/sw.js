// Flamingo's service worker: makes the app installable and lets it open without a connection.
// The app shell (HTML, JS, CSS, icons) is served cache-first after the first visit and refreshed
// in the background. Conversations, voice and progress (/eve/...) always go to the network.
const CACHE = "flamingo-v10"; // bump to refresh the shell (new icons)
const SHELL = ["/", "/manifest.webmanifest", "/icon.svg", "/icon-192.png", "/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    // Only old app shells: the literal ear's model (transformers-cache, ~90 MB) must survive updates.
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith("flamingo-") && k !== CACHE).map((k) => caches.delete(k))),
    ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/eve/")) return;

  // Pages: network first so a new version shows up right away; the cached shell when offline.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put("/", copy));
          return res;
        })
        .catch(() => caches.match("/")),
    );
    return;
  }

  // Assets: cached copy right away, refreshed in the background.
  event.respondWith(
    caches.match(request).then((cached) => {
      const fresh = fetch(request).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return res;
      });
      return cached ?? fresh;
    }),
  );
});
