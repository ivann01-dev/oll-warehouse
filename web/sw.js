// OLL Warehouse – service worker. Makes the site installable as an app and lets it open and run
// WITHOUT internet: the app's own files and the libraries it loads (Firebase, Excel/PDF readers,
// QR reader, fonts) are kept on the device. The records themselves are kept offline by Firebase.
const CACHE = "oll-wh-v13";
const SHELL = ["./", "./index.html", "./claude-adapter.js", "./firebase-config.js", "./manifest.webmanifest",
  "./icons/oll-logo.jpg", "./icons/apple-touch-icon-v5.png", "./icons/icon-192-v5.png", "./icons/icon-512-v5.png"];
const FB = "10.14.1";
const LIBS = ["app", "auth", "firestore", "storage"].map(n => `https://www.gstatic.com/firebasejs/${FB}/firebase-${n}-compat.js`);
// hosts whose files never change once published (versioned URLs) – keep them on the device
const LIB_HOSTS = ["www.gstatic.com", "cdnjs.cloudflare.com", "cdn.jsdelivr.net", "fonts.googleapis.com", "fonts.gstatic.com"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(async c => {
    await c.addAll(SHELL);
    await Promise.all(LIBS.map(u => fetch(u, { mode: "no-cors" }).then(r => c.put(u, r)).catch(() => {})));
  }).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const u = new URL(e.request.url);
  // libraries: from the device first, network only the first time
  if (LIB_HOSTS.includes(u.host)) {
    if (u.host === "www.gstatic.com" && !u.pathname.startsWith("/firebasejs/")) return;
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
      if (r.ok || r.type === "opaque") { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return r;
    })));
    return;
  }
  if (u.origin !== location.origin) return;   // Firebase database / sign-in traffic is handled by Firebase itself
  // the app's own files: newest from the network, saved copy when offline
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match("./index.html"))));
});
