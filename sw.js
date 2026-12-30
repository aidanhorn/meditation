'use strict';

// Makes the app open with no signal. Files are answered from the cache at once
// and refreshed in the background, so a change shows the next time it opens.
const CACHE = 'meditation-timer';
const FILES = [
  './',
  'install.html',
  'style.css',
  'app.js',
  'manifest.webmanifest',
  'audio/sit-v1.mp3.gz',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;

  const opened = caches.open(CACHE);
  const update = opened.then(async cache => {
    const response = await fetch(request, { cache: 'no-cache' });
    if (response.ok) await cache.put(request, response.clone());
    return response;
  });
  event.waitUntil(update.catch(() => {}));
  event.respondWith(
    opened.then(async cache => (await cache.match(request, { ignoreSearch: true })) || update),
  );
});
