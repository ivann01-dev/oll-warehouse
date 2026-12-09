// OLL Warehouse – service worker. Makes the site installable as an app and lets the
// app screen open even with a weak connection. Only this site's own files are cached;
// Firebase (records, sign-in, photos) is never cached here.
const CACHE = "oll-wh-v10";
const SHELL = ["./", "./index.html", "./claude-adapter.js", "./firebase-config.js", "./manifest.webmanifest",
  "./icons/oll-logo.jpg", "./icons/apple-touch-icon-v5.png", "./icons/icon-192-v5.png", "./icons/icon-512-v5.png"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Network first (so updates show at once), cached copy when offline.
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match("./index.html"))));
});
