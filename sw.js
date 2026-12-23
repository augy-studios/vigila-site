// Bump on every change to anything this worker serves, not once per release.
// The browser only sees an update when this file's bytes change, so a deploy
// that leaves VERSION alone never reaches anybody who has the site cached.
const VERSION = "2026-12-23.2";
const CACHE = `vigila-${VERSION}`;

// Third-party files at pinned URLs: the font, highlight.js. Kept across
// versions, because the font files are only known once a page has asked for
// them and cannot be listed here in advance.
const CDN_CACHE = "vigila-cdn";
const CDN_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com", "cdnjs.cloudflare.com"];

// Everything the home page needs to render with no network. Install fails if
// any of these is missing, which is what keeps a half-cached version from
// ever becoming the one on screen.
const ASSETS = [
  "/",
  "/style.css",
  "/liquid-glass.css",
  "/js/glass.js",
  "/js/glass-blobs.js",
  "/js/glass-page.js",
  "/script.js",
  "/js/icons.js",
  "/js/ui.js",
  "/js/theme.js",
  "/js/sw-update.js",
  "/manifest.json",
  "/favicon.ico",
  "/vigilaicon.png",
  "/vigilaicon-192.png",
  "/vigilaicon-512.png",
];

// Nice to have offline, but not worth refusing to install over. "/404" and not
// "/404.html": cleanUrls redirects the latter, and a redirected response cannot
// answer a navigation.
const OPTIONAL_ASSETS = ["/404", "/404.css"];

// Both highlight.js sheets, since the mode can change while offline, including
// by itself at 09:00 and 18:00.
const CDN_ASSETS = [
  "https://fonts.googleapis.com/css2?family=Jua&display=swap",
  "https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/atom-one-light.min.css",
  "https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/atom-one-dark.min.css",
];

async function precache() {
  const cache = await caches.open(CACHE);
  // cache: "reload" skips the HTTP cache, so a new version is never assembled
  // from files the browser kept from the old one.
  await cache.addAll(ASSETS.map((url) => new Request(url, { cache: "reload" })));

  await Promise.all(
    OPTIONAL_ASSETS.map((url) =>
      fetch(url, { cache: "reload" })
        .then((response) => cache.put(url, response))
        .catch(() => {})
    )
  );

  const cdn = await caches.open(CDN_CACHE);
  await Promise.all(
    CDN_ASSETS.map(async (url) => {
      if (await cdn.match(url)) return;
      try {
        const response = await fetch(url, { mode: "cors", credentials: "omit" });
        if (response.ok) await cdn.put(url, response);
      } catch {}
    })
  );
}

// No skipWaiting() here. A new version installs and then waits until somebody
// presses Reload in the update bar.
self.addEventListener("install", (event) => {
  event.waitUntil(precache());
});

// No clients.claim() here either, for the same reason.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE && key !== CDN_CACHE).map((key) => caches.delete(key))
      )
    )
  );
});

self.addEventListener("message", (event) => {
  const type = typeof event.data === "string" ? event.data : event.data?.type;

  // The only place either of these is ever called.
  if (type === "skip-waiting") {
    event.waitUntil(self.skipWaiting().then(() => self.clients.claim()));
  }
});

// Pages come from this version's cache, so the markup always matches the
// scripts beside it. Query strings are ignored so a tracking parameter does
// not miss the cache.
async function servePage(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;

  try {
    return await fetch(request);
  } catch {
    return (await cache.match("/404")) || Response.error();
  }
}

// Cache first, and never refreshed in the background: writing a new deploy's
// files into this version's cache is how a reader ends up running old markup
// against new scripts. New files arrive with a new VERSION instead.
async function serveAsset(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}

async function serveCdn(request) {
  const cache = await caches.open(CDN_CACHE);
  const cached = await cache.match(request.url);
  if (cached) return cached;

  // Asked for again with CORS, so what gets stored is a readable response and
  // not an opaque one, which browsers bill at several megabytes of quota each.
  try {
    const response = await fetch(request.url, { mode: "cors", credentials: "omit" });
    if (response.ok) cache.put(request.url, response.clone());
    return response;
  } catch {
    return fetch(request);
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    event.respondWith(request.mode === "navigate" ? servePage(request) : serveAsset(request));
  } else if (CDN_HOSTS.includes(url.hostname)) {
    event.respondWith(serveCdn(request));
  }
  // Anything else, analytics and ads, goes to the network untouched and
  // uncached.
});
