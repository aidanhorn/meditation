'use strict';

// Makes the app open with no signal. Files are answered from the cache at once
// and refreshed in the background, so a change shows the next time it opens.
importScripts('downloads.js'); // Counts what this worker fetches.

const CACHE = 'meditation-timer';
const TRACK = 'audio/sit-v1.mp3.gz';
const FILES = [
  './',
  'install.html',
  'style.css',
  'app.js',
  'downloads.js',
  'manifest.webmanifest',
  TRACK,
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(async cache => {
    // The page has usually saved the bell track already. Don't fetch it twice.
    const saved = await cache.match(TRACK);
    await cache.addAll(FILES.filter(file => !(saved && file === TRACK)));
  }));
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
