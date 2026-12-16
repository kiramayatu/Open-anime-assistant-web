/* Open Anime Assistant — Security-Hardened PWA Service Worker
 * - Strictly NEVER caches /api/, /llm/, /tts/, /asr, /workspaces, /artifacts, WebSockets,
 *   requests with Authorization headers, or URLs with api_key parameters.
 * - Only caches static shell assets (icons, manifest, CSS) for fast mobile PWA launch.
 */
const CACHE_NAME = "oa-pwa-shell-v1";
const PRECACHE_URLS = [
  "/manifest.webmanifest",
  "/assets/pwa-icon.svg",
  "/favicon.ico",
];

const NEVER_CACHE_PREFIXES = [
  "/api/",
  "/llm/",
  "/tts/",
  "/asr",
  "/workspaces",
  "/artifacts",
  "/client-ws",
  "/tts-ws",
  "/proxy-ws",
  "/healthz",
  "/cache/",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  let url;
  try {
    url = new URL(req.url);
  } catch (_) {
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (req.headers.has("Authorization") || url.searchParams.has("api_key")) return;
  if (NEVER_CACHE_PREFIXES.some((p) => url.pathname.startsWith(p))) return;

  const isStaticAsset =
    url.pathname === "/manifest.webmanifest" ||
    url.pathname === "/favicon.ico" ||
    url.pathname.endsWith(".css") ||
    url.pathname.endsWith(".svg") ||
    url.pathname.endsWith(".woff2");

  if (!isStaticAsset) return;

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(req);
      const networkFetch = fetch(req)
        .then((resp) => {
          if (resp && resp.status === 200 && resp.type === "basic") {
            cache.put(req, resp.clone());
          }
          return resp;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});

