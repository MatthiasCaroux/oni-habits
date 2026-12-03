// Service worker ONI Habits : l'app marche hors ligne.
// Pense à changer VERSION à chaque mise en ligne pour que les téléphones récupèrent la nouvelle version.
const VERSION = 'oni-habits-v23';
const FONTS = 'oni-habits-fonts';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/dates.js',
  './js/store.js',
  './js/xp.js',
  './js/ui.js',
  './js/views.js',
  './js/config.js',
  './js/cloud.js',
  './js/sante.js',
  './js/stats.js',
  './js/bilan.js',
  './js/social.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-64.png'
];

self.addEventListener('install', (event) => {
  // cache: 'reload' : on prend les fichiers sur le serveur, pas dans le cache du navigateur.
  event.waitUntil(caches.open(VERSION)
    .then((c) => c.addAll(ASSETS.map((a) => new Request(a, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== FONTS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Rappel envoyé par le serveur.
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { body: event.data ? event.data.text() : '' }; }
  event.waitUntil(self.registration.showNotification(data.title || 'ONI Habits', {
    body: data.body || 'Pense à remplir ta journée.',
    icon: './icons/icon-192.png',
    badge: './icons/favicon-64.png',
    tag: 'oni-rappel',
    data: { url: data.url || './#/jour' }
  }));
});

// Appui sur la notification : on ouvre (ou on ramène) l'app sur la journée.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || './#/jour', self.registration.scope).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const win = list.find((c) => c.url.startsWith(self.registration.scope));
    if (win) return win.navigate(url).then((c) => (c || win).focus()).catch(() => win.focus());
    return self.clients.openWindow(url);
  }));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Polices Google et module Supabase (version figée) : cache d'abord, réseau ensuite.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com' || url.hostname === 'cdn.jsdelivr.net') {
    event.respondWith(
      caches.open(FONTS).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        cache.put(req, res.clone());
        return res;
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Pages : réseau d'abord pour avoir la dernière version, cache si hors ligne.
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match('./index.html')));
    return;
  }

  // Fichiers de l'app : cache tout de suite, mise à jour en arrière-plan.
  event.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const hit = await cache.match(req);
      const net = fetch(req).then((res) => {
        if (res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => hit);
      return hit || net;
    })
  );
});
