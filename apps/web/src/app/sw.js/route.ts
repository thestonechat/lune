/**
 * Lune's service worker, served as /sw.js. It keeps the app shell on the device so opening the app never waits on the
 * network: pages, their scripts and the screen payloads Next asks for are answered from here and refreshed behind
 * that. Data is not: /api always goes to the network, and what it answered is kept by the query cache
 * (src/lib/query-client.ts).
 *
 * The script names its build (next.config.ts), so every deploy is a new worker with a cache of its own. The browser
 * finds it when the app asks (src/lib/service-worker.ts); it takes over at once and drops what earlier builds kept, so
 * nothing is ever answered from a build other than the one in charge.
 */
const worker = `const CACHE = "lune-shell-${process.env.BUILD_TIME}";

// The start URL is kept before this worker takes over: its build opens offline from then on, wherever the visit began.
self.addEventListener("install", (event) => event.waitUntil(caches.open(CACHE).then((cache) => cache.add("/")).then(() => self.skipWaiting())));
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  ),
);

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
  event.waitUntil(fresh.then((response) => keep(cache, request, response.clone())).catch(() => undefined));
  return cached ?? fresh;
}

// Only what the server calls cacheable. A route rendered per request (an [id] page) says nothing and stays out, so
// what is kept never grows with use.
function keep(cache, request, response) {
  const policy = response.headers.get("cache-control");
  if (response.status === 200 && policy && !policy.includes("no-store")) return cache.put(request, response);
}
`;

export const GET = () => new Response(worker, { headers: { "Content-Type": "text/javascript" } });
