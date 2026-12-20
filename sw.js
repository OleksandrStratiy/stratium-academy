/**
 * sw.js — робота порталу без інтернету.
 *
 * • Файли порталу (index, js, css, data) — спершу мережа, без мережі — кеш.
 *   Так оновлення з GitHub доходять одразу, а офлайн працює остання версія.
 * • Бібліотеки з CDN (Skulpt, CodeMirror, шрифти) — з кешу, оновлюються у фоні.
 * • Supabase і вхід через Google не кешуються ніколи.
 *
 * Змінив цю логіку — підніми VERSION, щоб браузери взяли новий sw.js.
 */
const VERSION = "v1";
const APP_CACHE = `stratium-app-${VERSION}`;
const CDN_CACHE = `stratium-cdn-${VERSION}`;
const NETWORK_TIMEOUT = 5000;

const CDN_HOSTS = [
  "cdn.jsdelivr.net",
  "cdnjs.cloudflare.com",
  "fonts.googleapis.com",
  "fonts.gstatic.com"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(APP_CACHE)
      .then((cache) => cache.addAll(["./", "index.html", "manifest.webmanifest"]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k.startsWith("stratium-") && k !== APP_CACHE && k !== CDN_CACHE)
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// Сторінка після першого відкриття надсилає список усього, що вже
// завантажила, — щоб офлайн працював з першого ж візиту.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "precache" || !Array.isArray(event.data.urls)) return;

  event.waitUntil(Promise.all(
    event.data.urls.map(async (url) => {
      const kind = classify(new URL(url));
      if (!kind) return;
      const cache = await caches.open(kind === "app" ? APP_CACHE : CDN_CACHE);
      if (await cache.match(url)) return;
      try {
        const res = await fetch(url, kind === "cdn" ? { mode: "no-cors" } : {});
        if (res.ok || res.type === "opaque") await cache.put(url, res);
      } catch {}
    })
  ));
});

function classify(url) {
  if (url.origin === self.location.origin) return "app";
  if (CDN_HOSTS.includes(url.hostname)) return "cdn";
  return null;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  const kind = classify(url);
  if (!kind) return;   // Supabase, Google — завжди напряму

  event.respondWith(kind === "app" ? networkFirst(event) : cacheFirst(event));
});

async function networkFirst(event) {
  const req = event.request;
  const cache = await caches.open(APP_CACHE);

  const fromNetwork = fetch(req).then((res) => {
    if (res.ok) cache.put(req, res.clone());
    return res;
  });

  // Повільний шкільний інтернет: не чекаємо вічно, якщо є що показати
  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT));

  try {
    const res = await Promise.race([fromNetwork, timeout]);
    if (res) return res;
  } catch {}

  const cached =
    (await cache.match(req)) ||
    (await cache.match(req, { ignoreSearch: true })) ||
    (req.mode === "navigate" ? await cache.match("index.html") : null);

  if (cached) {
    event.waitUntil(fromNetwork.catch(() => {}));
    return cached;
  }
  return fromNetwork;
}

async function cacheFirst(event) {
  const req = event.request;
  const cache = await caches.open(CDN_CACHE);
  const cached = await cache.match(req);

  const update = fetch(req).then((res) => {
    if (res.ok || res.type === "opaque") cache.put(req, res.clone());
    return res;
  });

  if (cached) {
    event.waitUntil(update.catch(() => {}));
    return cached;
  }
  return update;
}
