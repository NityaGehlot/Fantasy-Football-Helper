// FF Helper service worker: shows push notifications sent by the push job
// (scripts/push/send.ts) and opens the right screen when one is tapped.
// Lives at the site root (…/Fantasy-Football-Helper/sw.js on GitHub Pages).

const BASE = new URL('./', self.location.href); // the app's root, with a trailing slash

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = typeof data.title === 'string' && data.title ? data.title : 'FF Helper';
  const url = typeof data.url === 'string' ? data.url : '';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === 'string' ? data.body : '',
      icon: new URL('push-icon.png', BASE).href,
      badge: new URL('push-icon.png', BASE).href,
      tag: url || undefined, // a newer push for the same screen replaces the older one
      data: { url },
    })
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const raw = (event.notification.data && event.notification.data.url) || '';
  // Only ever open pages of this app ("?open=…" links), never another site.
  const query = raw.startsWith('?') ? raw : '';
  const target = new URL(query, BASE).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find(w => w.url.startsWith(BASE.href));
      if (open) {
        await open.focus();
        open.postMessage({ type: 'ffh-open', search: query });
        return;
      }
      await self.clients.openWindow(target);
    })()
  );
});
