"use strict";
/* Service worker de Las Crepinenas:
   1) Muestra las notificaciones de pedido nuevo y de preparación
      (en Android Chrome no se pueden crear con new Notification()).
   2) Modo sin internet: guarda la página (HTML, CSS, JS, logo) para
      poder abrirla y seguir vendiendo sin red. Las acciones se encolan
      en app.js y se sincronizan al volver la conexión.
   La página se sirve de la caché y se actualiza en segundo plano
   (stale-while-revalidate), para no quedarse con código viejo tras
   publicar cambios en GitHub Pages. */
const CACHE = "crepinenas-v24-admin-sin-aprobacion";
const SHELL = ["./", "./index.html", "./assets/index.css", "./assets/index.js",
  "./config.js", "./assets/logo.png", "./manifest.webmanifest",
  "./assets/icon-192.png", "./assets/icon-512.png",
  "./assets/icon-maskable-512.png", "./assets/apple-touch-icon.png"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(SHELL).catch(() => {}))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  /* Solo la propia página: Supabase y demás siempre van a la red. */
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(e.request, {ignoreSearch: true});
    const network = fetch(e.request).then(res => {
      if (res && res.ok) cache.put(e.request, res.clone()).catch(() => {});
      return res;
    }).catch(() => null);
    if (cached) { network.catch(() => {}); return cached; }
    const res = await network;
    if (res) return res;
    /* Sin red y sin caché de esa ruta: sirve la página guardada. */
    const shell = await cache.match("./index.html", {ignoreSearch: true});
    if (shell) return shell;
    throw new Error("Sin internet y sin copia guardada de la página.");
  })());
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({type: "window", includeUncontrolled: true});
    for (const client of list) {
      if ("focus" in client) {
        await client.focus();
        client.postMessage({type: "crepi-open-view", view: (e.notification.data && e.notification.data.view) || "espera"});
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow("./");
  })());
});
