/**
 * Lune's app shell, kept on the device so opening the app never waits on the network: pages, their scripts and the
 * screen payloads Next asks for are answered from here and refreshed behind that. Data is not: /api always goes to
 * the network, and what it answered is kept by the query cache (src/lib/query-client.ts).
 */
const CACHE = "lune-shell";

// The start URL is kept from the first visit on, wherever that visit began.
self.addEventListener("install", (event) => event.waitUntil(caches.open(CACHE).then((cache) => cache.add("/")).then(() => self.skipWaiting())));
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  event.respondWith(answer(event, url));
});

async function answer(event, url) {
  const { request } = event;
  const cache = await caches.open(CACHE);
  // Next folds the headers its payloads vary by into the URL (?_rsc=…), so the URL alone names one.
  const cached = await cache.match(request, { ignoreVary: true });
  // Build output is named by its content: a kept copy never goes out of date.
  if (cached && url.pathname.startsWith("/_next/static/")) return cached;
  const fresh = fetch(request);
  event.waitUntil(fresh.then((response) => keep(request, response.clone(), cached)).catch(() => undefined));
  return cached ?? fresh;
}

async function keep(request, response, cached) {
  // Only what the server calls cacheable. A route rendered per request (an [id] page) says nothing and stays out,
  // so what is kept never grows with use.
  const policy = response.headers.get("cache-control");
  if (response.status !== 200 || !policy || policy.includes("no-store")) return;
  // A page that changed means a new deploy: nothing kept from the old one is carried into it.
  if (cached && request.mode === "navigate" && cached.headers.get("etag") !== response.headers.get("etag")) await caches.delete(CACHE);
  await (await caches.open(CACHE)).put(request, response);
}
