'use strict';

// Makes the app open with no signal. The pages, scripts and styles are saved as
// one complete set and answered only from it, so they can't get out of step.
// A newer set is fetched in the background and used from the next open.
importScripts('downloads.js'); // Counts what this worker fetches.

const CACHE = 'meditation-timer'; // The bell track (app.js saves it too) and icons.
const SET = 'meditation-timer-files-'; // One cache for each set of app files.
const TRACK = 'audio/sit-v1.mp3.gz';
const FILES = [
  './',
  'index.html',
  'install.html',
  'style.css',
  'app.js',
  'downloads.js',
  'manifest.webmanifest',
];
// Pictures can't break the script by being older, so they are saved just once.
const ICONS = ['icons/icon-192.png', 'icons/icon-512.png'];

// addAll saves every file or none, so a set with anything in it is complete.
async function fetchSet() {
  const name = SET + Date.now();
  const cache = await caches.open(name);
  try {
    await cache.addAll(FILES.map(file => new Request(file, { cache: 'no-cache' })));
  } catch (error) {
    await caches.delete(name);
    throw error;
  }
}

// The newest complete set. Any older than it are deleted.
async function newestSet() {
  const names = (await caches.keys()).filter(name => name.startsWith(SET)).sort().reverse();
  for (const [index, name] of names.entries()) {
    const cache = await caches.open(name);
    if ((await cache.keys()).length) {
      await Promise.all(names.slice(index + 1).map(old => caches.delete(old)));
      return cache;
    }
  }
}

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(async cache => {
    // The page has usually saved the bell track already. Don't fetch it twice.
    if (!(await cache.match(TRACK))) await cache.add(TRACK);
    await cache.addAll(ICONS);
    await fetchSet();
  }));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.open(CACHE).then(async cache => {
    // The previous worker saved the app files here one by one.
    const kept = [TRACK, ...ICONS].map(file => new URL(file, location.href).href);
    for (const request of await cache.keys()) {
      if (!kept.includes(request.url)) await cache.delete(request);
    }
    await self.clients.claim();
  }));
});

// The set behind the page now open. It is chosen as a page opens and kept for
// everything that page then asks for.
let serving;

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;

  const opening = request.mode === 'navigate';
  if (opening || !serving) serving = newestSet();
  const answer = serving.then(async set =>
    (await set?.match(request, { ignoreSearch: true })) ||
    (await caches.match(request, { cacheName: CACHE })) ||
    fetch(request));
  event.respondWith(answer);
  if (opening) event.waitUntil(answer.then(fetchSet).catch(() => {}));
});
