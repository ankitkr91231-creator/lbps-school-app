/* LBPS School app - service worker (v3)
   Pages: network first, cached copy only when offline (so a bad cache can never block the app).
   Other files: serve from cache, refresh in background. */
const CACHE = 'lbps-app-v20';
const SHELL = ['./index.html', './config.js', './lang.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];
const PDF_LIB = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
const SUPA_LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.116.0';
const SUPA_LIB_B = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
const LIBS = [PDF_LIB, SUPA_LIB, SUPA_LIB_B];
const INDEX = new URL('./index.html', self.location).href;

// A response that came through a redirect cannot be used to answer a page load, so rebuild it as a plain one.
async function clean(r) {
  if (!r.redirected) return r;
  const body = await r.blob();
  return new Response(body, {status: 200, statusText: 'OK', headers: r.headers});
}
async function store(cache, key, r) {
  if (r && r.ok && r.type !== 'opaqueredirect') await cache.put(key, await clean(r.clone()));
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    for (const u of SHELL) { try { await store(c, new URL(u, self.location).href, await fetch(u, {cache: 'reload'})); } catch (err) {} }
    for (const L of LIBS) { try { await store(c, L, await fetch(L, {mode: 'cors'})); } catch (err) {} }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try { return await fetch(req); }
      catch (err) {
        const c = await caches.open(CACHE);
        return (await c.match(INDEX)) || new Response('You are offline. Open the app once with internet first.', {status: 503, headers: {'Content-Type': 'text/plain'}});
      }
    })());
    return;
  }

  if (url.origin !== self.location.origin && !LIBS.includes(url.href)) return;

  // settings file: always try the network first so a new configuration is picked up straight away
  if (url.origin === self.location.origin && url.pathname.endsWith('/config.js')) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      try { const r = await fetch(req); await store(c, req, r); return r; }
      catch (err) { return (await c.match(req, {ignoreSearch: true})) || new Response('', {status: 504}); }
    })());
    return;
  }
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req, {ignoreSearch: true});
    const net = fetch(req).then(async r => { await store(c, req, r); return r; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || new Response('', {status: 504});
  })());
});

/* Phone notifications (web push) */
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = {title: 'Lord Buddha Public School', body: e.data ? e.data.text() : ''}; }
  const title = d.title || 'Lord Buddha Public School';
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    data: {url: d.url || './'}
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const target = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const all = await clients.matchAll({type: 'window', includeUncontrolled: true});
    for (const c of all) {
      if (c.url.startsWith(self.registration.scope) && 'focus' in c) {
        try { if ('navigate' in c) await c.navigate(target); } catch (err) {}
        return c.focus();
      }
    }
    return clients.openWindow(target);
  })());
});
