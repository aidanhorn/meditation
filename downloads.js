'use strict';

// Adds up what this app has fetched over the network today, for the line under
// Start. The page and the service worker both load it, as both download things.
const downloads = (() => {
  const KEY = 'downloaded-today';
  const api = { read, onChange: () => {} };
  if (!self.caches || !navigator.locks) return api;

  const channel = new BroadcastChannel(KEY);
  channel.onmessage = () => api.onChange();

  // Bytes so far today, on this phone's clock.
  async function read() {
    if (!self.caches) return 0;
    const saved = await (await (await caches.open(KEY)).match(KEY))?.json();
    return saved?.day === new Date().toDateString() ? saved.bytes : 0;
  }

  function add(entries) {
    // transferSize is what crossed the network: nothing for a saved copy.
    const bytes = entries
      .filter(entry => entry.name.startsWith(location.origin))
      .reduce((sum, entry) => sum + entry.transferSize, 0);
    if (!bytes) return;
    navigator.locks.request(KEY, async () => {
      const total = { day: new Date().toDateString(), bytes: (await read()) + bytes };
      await (await caches.open(KEY)).put(KEY, new Response(JSON.stringify(total)));
      api.onChange();
      channel.postMessage(null);
    });
  }

  for (const type of ['navigation', 'resource']) {
    new PerformanceObserver(list => add(list.getEntries())).observe({ type, buffered: true });
  }
  return api;
})();
