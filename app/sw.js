// Offline cache for the browser / home-screen version of Port & Pour.
// Not used inside the Android app, where the files ship in the package.
// Strategy: serve from cache at once, refresh the cached copy in the background,
// so a new release shows up on the second load without any version bump.
const CACHE = "portandpour-v1";
const ASSETS = [
  "./",
  "index.html",
  "history.html",
  "library.html",
  "settings.html",
  "privacy.html",
  "style.css",
  "css/gate.css",
  "css/library.css",
  "data/recipes.json",
  "icon.svg",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "manifest.webmanifest",
  "js/gate.js",
  "js/history.js",
  "js/library.js",
  "js/model.js",
  "js/recipes.js",
  "js/settings.js",
  "js/stats.js",
  "js/store.js",
  "js/today.js",
  "js/ui.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  // Only remove this app's own old caches; another app may share the origin.
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("portandpour-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const fresh = fetch(req)
        .then((res) => { if (res.ok) cache.put(req, res.clone()); return res; })
        .catch(() => cached);
      if (cached) { event.waitUntil(fresh); return cached; }
      return fresh;
    })
  );
});
