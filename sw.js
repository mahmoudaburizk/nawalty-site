// بيخلّي التطبيق يفتح من غير نت، وبيوفّر النت والسيرفر
const CACHE = 'nawalty-v10';
const IMG = 'souq-img-v1';
const IMG_MAX = 200;
const FILES = ['./', './index.html', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png', './logo.svg', './logo-light.svg', './logo-mark.svg'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== IMG).map(k => caches.delete(k)))));
  self.clients.claim();
});

async function trim(name, max) {
  const c = await caches.open(name); const keys = await c.keys();
  for (let i = 0; i < keys.length - max; i++) await c.delete(keys[i]);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // صور السوق: مرة واحدة من السيرفر وبعد كده من الجهاز (الصورة مابتتغيرش)
  if (url.hostname.endsWith('.supabase.co') && url.pathname.includes('/storage/v1/object/public/')) {
    e.respondWith(caches.open(IMG).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok || r.type === 'opaque') { c.put(req, r.clone()); trim(IMG, IMG_MAX); }
      return r;
    }));
    return;
  }

  if (url.origin !== location.origin) return;
  if (url.pathname.endsWith('/version.json')) return; // ملف النسخة دايمًا من النت
  // ملفات التطبيق: النسخة الجديدة لو النت سريع، ولو بطيء (أكتر من ٣ ثواني) أو مقطوع نفتح المتخزنة فورًا
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const net = fetch(req).then(r => { if (r.ok) cache.put(req, r.clone()); return r; });
    const cached = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
    if (!cached) return net.catch(() => cache.match('./index.html'));
    const timeout = new Promise(res => setTimeout(() => res(cached), 3000));
    e.waitUntil(net.catch(() => {}));
    return Promise.race([net.catch(() => cached), timeout]);
  })());
});

// إشعارات حقيقية: بوست جديد، رسالة، تعليق على بوستك
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : '' }; }
  // التطبيق لو مفتوح: نقوله إن فيه جديد (رسالة المدير تظهر على طول)
  clients.matchAll({ type: 'window' }).then(ws => ws.forEach(w => w.postMessage({ type: 'push', tag: d.tag || '' })));
  e.waitUntil(self.registration.showNotification(d.title || 'خيرات', {
    body: d.body || '', icon: 'icon-192.png', tag: d.tag || undefined, renotify: !!d.tag,
    dir: 'rtl', lang: 'ar', data: { url: d.url || './' },
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope)) { await w.focus(); w.postMessage({ type: 'open', url }); return; }
    }
    await clients.openWindow(url);
  })());
});
