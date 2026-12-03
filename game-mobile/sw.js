'use strict';
/* سرویس‌ورکر «مارمولک عاشق» — کش کامل برای بازی آفلاین */
const CACHE_NAME = 'lizard-mobile-v10';

const PRECACHE = [
  './',
  'index.html',
  'style.css',
  'game.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'assets/back.png',
  'assets/turn.png',
  'assets/front.png',
  'assets/shy.png',
  'assets/side.png',
  'assets/sitting.png',
  'assets/kissblow.png',
  'assets/heart.png',
  'assets/sulk.png',
  'assets/bliss.png',
  'assets/kiss.png',
  'assets/joy.png',
  'assets/holdfirm.png',
  'assets/shycover.png',
  'assets/top.png',
  'assets/bottom.png',
  'assets/bottomhold.png',
  'assets/crystal-heart.png',
  'assets/menu-bg.png',
  'assets/background.png',
  'assets/anim-turn.png',
  'assets/anim-sulk.png',
  'assets/anim-idle.png',
  'assets/anim-kissblow.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok && new URL(req.url).origin === self.location.origin) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      }).catch(() => {
        if (req.mode === 'navigate') return caches.match('index.html');
        return Response.error();
      });
    })
  );
});
