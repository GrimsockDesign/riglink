// RIG//LINK service worker: lets the dash install as an app and open with no signal.
// App files: try the network first (so updates arrive), fall back to the cache when offline or slow.
// Both skip the browser's HTTP cache (GitHub Pages lets it keep files 10 min), so an update never mixes old and new files.
// Fonts: cache first. RAVEN Worker calls and anything else cross-origin: not touched.
const VERSION = "rl-v1.2.2";
const SHELL = ["./", "index.html", "theme.css", "dash.css", "app.js", "obd.js", "sim.js", "diag.js", "maint.js", "pretrip.js", "log.js", "raven.js", "voice.js", "truck.js", "intent.js",
  "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-192.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png"];
const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== "rl-fonts").map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request; if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (FONT_HOSTS.includes(url.hostname)) { e.respondWith(fontFirst(req)); return; }
  if (url.origin !== self.location.origin) return;
  e.respondWith(networkFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  try {
    const res = await Promise.race([fetch(req.url, { cache: "no-cache", credentials: "same-origin" }), new Promise((_, rej) => setTimeout(() => rej(new Error("slow")), 3500))]);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    const hit = await cache.match(req, { ignoreSearch: true }) || (req.mode === "navigate" ? await cache.match("index.html") : null);
    return hit || new Response("Offline", { status: 503 });
  }
}
async function fontFirst(req) {
  const cache = await caches.open("rl-fonts");
  const hit = await cache.match(req); if (hit) return hit;
  try { const res = await fetch(req); if (res.ok || res.type === "opaque") cache.put(req, res.clone()); return res; }
  catch { return new Response("", { status: 503 }); }
}
