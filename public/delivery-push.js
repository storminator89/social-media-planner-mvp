// Dedicated, narrow-scope push worker. No fetch handler, offline cache or
// permission to navigate to a URL supplied by a notification.
const windows = () => self.clients.matchAll({type: 'window', includeUncontrolled: true});
const planner = windowClient => {
  const url = new URL(windowClient.url);
  return url.origin === self.location.origin && (url.pathname === '/' || url.pathname === '/index.html');
};

self.addEventListener('push', event => {
  event.waitUntil(
    (async () => {
      let data;
      try {
        data = event.data?.json();
      } catch {
        /* Still show a generic, visible notification. */
      }
      const test = data?.v === 1 && data.type === 'test';
      const reminder = data?.v === 1 && data.type === 'issues' && data.urgent === false;
      const count = Number.isSafeInteger(data?.count) && data.count > 0 && data.count <= 501 ? data.count : 0;
      const title = test ? 'Takt · Testnachricht' : reminder ? 'Takt · Freigabe offen' : 'Takt · Versand prüfen';
      const body = test
        ? 'Dein Browser empfängt Versandwarnungen.'
        : reminder
          ? count === 1
            ? 'Ein Termin wartet auf deine Freigabe.'
            : count + ' Termine warten auf deine Freigabe.'
          : count > 1
            ? count + ' neue Hinweise zur Veröffentlichung.'
            : 'Öffne Takt, um den Versandstatus zu prüfen.';
      await self.registration.showNotification(title, {
        body,
        lang: 'de',
        tag: test ? 'takt-delivery-test' : 'takt-delivery',
        renotify: true
      });
      for (const client of await windows()) {
        if (planner(client)) client.postMessage({type: test ? 'takt-push-tested' : 'takt-push-received'});
      }
    })()
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      // Preserve unsaved work. Never navigate an open composer away.
      const existing = (await windows()).find(planner);
      if (existing) {
        try {
          await existing.focus();
          existing.postMessage({type: 'takt-push-open'});
          return;
        } catch {
          /* A closing window may no longer be focusable. */
        }
      }
      await self.clients.openWindow(new URL('/#versandwarnungen', self.location.origin).href);
    })()
  );
});
