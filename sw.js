/* Macht die App ohne Netz startbar und liefert gespeicherte Essensfotos aus. */
"use strict";
const SHELL = "slimfast-app-85cf6b548c7f", PHOTOS = "slimfast-fotos";
const FILES = ["./", "app.css", "web.css", "core.js", "bridge.js", "app.js", "manifest.webmanifest", "fonts/bricolage.woff2", "fonts/figtree.woff2", "icon-180.png", "icon-192.png", "icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("slimfast-app-") && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url), scope = new URL(self.registration.scope);
  if (e.request.method !== "GET" || u.origin !== scope.origin || !u.pathname.startsWith(scope.pathname)) return;
  if (/\/photo\/p\d+$/.test(u.pathname)) {
    e.respondWith(caches.open(PHOTOS).then(c => c.match(u.href)).then(r => r || new Response("", { status: 404 })));
    return;
  }
  // Alle Dateien einer Version kommen zusammen aus dem Speicher; Neues lädt der Browser im Hintergrund.
  e.respondWith(caches.open(SHELL).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
