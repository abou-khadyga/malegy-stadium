/* ملعب المليجي — service worker
   • صفحة التطبيق: بتحاول الشبكة الأول (٣ ثواني) وبعدها الكاش — عشان التحديثات توصل فورًا.
   • الملفات الثابتة: من الكاش فورًا مع تحديث في الخلفية.
   • طلبات الخادم (Apps Script) ما تتخزّنش أبدًا — بيانات حيّة.
*/
const CACHE = 'malegy-stadium-v15';
const SHELL = [
  './',
  './index.html',
  './offline.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png'
];
const NET_TIMEOUT = 3000;

self.addEventListener('install', (e) => {
  /* نخزّن كل ملف لوحده: لو ملف واحد فشل، التثبيت ما يفشلش كله */
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(SHELL.map((u) =>
        fetch(u, { cache: 'reload' }).then((r) => { if (r && r.ok) return c.put(u, r); }).catch(() => {})
      )))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((list) => {
        /* نعيد تحميل أي صفحة مفتوحة مرة واحدة عشان تشوف النسخة الجديدة فورًا */
        list.forEach((c) => { try { c.navigate(c.url).catch(() => {}); } catch (err) {} });
      })
  );
});

function networkFirst(request) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (res) => { if (!settled) { settled = true; resolve(res); } };
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        caches.match('./index.html').then((hit) => resolve(hit || Response.error()));
      }
    }, NET_TIMEOUT);
    fetch(request, { cache: 'reload' }).then((res) => {
      clearTimeout(timer);
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put('./index.html', copy)).catch(() => {});
      }
      done(res);
    }).catch(() => {
      clearTimeout(timer);
      caches.match(request).then((hit) => hit || caches.match('./index.html')).then(done);
    });
  });
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;   /* طلبات الخادم لا تلمسها */
  if (e.request.method !== 'GET') return;

  /* ملف النسخة: دايمًا من الشبكة عشان نقدر نعرف إن فيه تحديث */
  if (url.pathname.endsWith('/version.json')) {
    e.respondWith(fetch(e.request, { cache: 'no-store' }));
    return;
  }

  /* صفحة التطبيق: شبكة أولًا وبعدها كاش */
  if (e.request.mode === 'navigate' || url.pathname.endsWith('/malegy-stadium/') || url.pathname.endsWith('/index.html')) {
    e.respondWith(networkFirst(e.request));
    return;
  }

  /* باقي الملفات: كاش فورًا مع تحديث في الخلفية */
  e.respondWith(
    caches.match(e.request).then((hit) => {
      const refresh = fetch(e.request, { cache: 'reload' }).then((res) => {
        if (res && res.ok) caches.open(CACHE).then((c) => c.put(e.request, res.clone())).catch(() => {});
        return res;
      }).catch(() => null);
      if (hit) return hit;
      return refresh.then((res) => res || caches.match('./index.html'));
    })
  );
});
