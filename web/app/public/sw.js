// A sunset worker, not an app worker. Messer Paste no longer installs a service worker
// (PROJECT.yaml: pwa: false); this file exists only so a browser that still has the old
// installable-surface worker registered replaces it on the next update check, drops the cached
// shell and is left with no worker at all. Delete it once no old install remains.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) await caches.delete(key);
      await self.registration.unregister();
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of clients) client.navigate(client.url).catch(() => {});
    })(),
  );
});
