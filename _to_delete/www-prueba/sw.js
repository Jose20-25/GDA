// Service worker: la app funciona sin internet.
// Archivos propios: primero la red (siempre la última versión) y, si no hay internet, lo guardado.
// Librerías externas (Firebase, jsPDF): primero lo guardado, porque no cambian.
const CACHE = "gda-v25-269345a0";
const ARCHIVOS = ["./","app.js","apple-touch-icon.png","c/chunk-C35G3BGE.js","c/chunk-K4SLKFGK.js","c/chunk-NM3QAQ4I.js","c/importar-L7IZT64S.js","fuentes/fraunces.woff2","icon-192.png","icon-512.png","index.html","invitado.html","invitado.js","manifest.json","pedir.html","pedir.js","style.css"];
const EXTERNOS = ["www.gstatic.com", "cdnjs.cloudflare.com"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (EXTERNOS.includes(u.host)) {
    e.respondWith(
      caches.match(e.request).then((r) => r || fetch(e.request).then((resp) => {
        if (resp.ok) { const copia = resp.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); }
        return resp;
      }))
    );
    return;
  }
  if (u.origin !== location.origin) return;
  // Los archivos de esta versión se sirven al instante desde el teléfono (la app abre rápido y sin internet).
  // Cuando se publica otra versión, este archivo cambia, se descargan los nuevos y la app avisa para recargar.
  const rel = u.pathname.slice(new URL(self.registration.scope).pathname.length) || "./";
  const esPagina = e.request.mode === "navigate" && rel === "./";
  if (esPagina || ARCHIVOS.includes(rel)) {
    e.respondWith(caches.open(CACHE).then((c) => c.match(esPagina ? "./" : rel).then((r) => r || fetch(e.request).then((resp) => {
      if (resp.ok) c.put(e.request, resp.clone());
      return resp;
    }))));
    return;
  }
  e.respondWith(
    fetch(e.request)
      .then((r) => { if (r.ok) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});

// Al tocar un aviso, abrir (o traer al frente) la app
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => (cs[0] ? cs[0].focus() : self.clients.openWindow("./"))));
});
