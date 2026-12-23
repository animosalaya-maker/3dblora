// BLORA CAD offline support: the app, its 3D engine and the parts you used keep working without internet.
// Pages and project data use the network first and fall back to the copy saved on this device; the app's code,
// fonts and the parts library are served from the device first. Signing out removes saved pages and project data.
const VERSION = "v1";
const STATIC = "blora-static-" + VERSION, PAGES = "blora-pages-" + VERSION, API = "blora-api-" + VERSION, PARTS = "blora-parts";
const KEEP = [STATIC, PAGES, API, PARTS];
const START = ["/", "/engineering", "/engineering/workspace", "/library", "/manifest.webmanifest", "/brand/blora-cad-logo-192.png"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(PAGES).then(cache => Promise.all(START.map(url =>
    fetch(url, { credentials: "same-origin" }).then(res => { if (res.ok && !res.redirected) return cache.put(url, res); }).catch(() => undefined)
  ))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("blora-") && !KEEP.includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("message", event => {
  if (event.data === "clear-private") event.waitUntil(Promise.all([caches.delete(API), caches.delete(PAGES)]));
});

const fromCacheFirst = async (cacheName, request) => {
  const cached = await caches.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (res.ok) (await caches.open(cacheName)).put(request, res.clone());
  return res;
};

const fromNetworkFirst = async (cacheName, request, fallbackIgnoringSearch) => {
  try {
    const res = await fetch(request);
    const login = res.redirected && new URL(res.url).pathname === "/login";
    if (res.ok && !login) (await caches.open(cacheName)).put(request, res.clone());
    return res;
  } catch (error) {
    const cache = await caches.open(cacheName);
    const hit = await cache.match(request) || (fallbackIgnoringSearch ? await cache.match(request, { ignoreSearch: true }) : undefined);
    if (hit) return hit;
    if (request.mode === "navigate") return new Response(OFFLINE_PAGE, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    throw error;
  }
};

self.addEventListener("fetch", event => {
  const request = event.request, url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.method !== "GET") {
    if (url.pathname === "/api/auth/logout") event.waitUntil(Promise.all([caches.delete(API), caches.delete(PAGES)]));
    return;
  }
  const path = url.pathname;
  if (path.startsWith("/parts/f/")) { event.respondWith(fromCacheFirst(PARTS, request)); return; }
  if (path === "/parts/index.json") { event.respondWith(fromNetworkFirst(PARTS, request, false)); return; }
  if (path.startsWith("/_next/static/") || path.startsWith("/fonts/") || path.startsWith("/brand/") || path.endsWith(".wasm")) { event.respondWith(fromCacheFirst(STATIC, request)); return; }
  if (path.startsWith("/api/")) {
    // project data you opened, so it opens again offline; live streams and the assistant stay online-only
    if (/^\/api\/(projects|library|auth\/me|account)(\/|$)/.test(path) && !path.endsWith("/events") && request.headers.get("accept") !== "text/event-stream") {
      event.respondWith(fromNetworkFirst(API, request, false));
    }
    return;
  }
  if (request.mode === "navigate" || request.headers.get("RSC") === "1") event.respondWith(fromNetworkFirst(PAGES, request, request.mode === "navigate"));
});

const OFFLINE_PAGE = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BLORA CAD</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#15160f;color:#efe4c8;font-family:system-ui,sans-serif;text-align:center}main{max-width:420px;padding:24px}a{color:#e0c47e}</style></head>
<body><main><h1>ما في إنترنت</h1><p>هالصفحة ما انفتحت قبل على هالجهاز. افتح <a href="/engineering">مساحة التصميم</a> أو مشروع فتحته من قبل، أو جرّب لما يرجع الاتصال.</p></main></body></html>`;
