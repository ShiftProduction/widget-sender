// بيخلّي واجهة التطبيق تفتح بسرعة؛ أي طلب لبرّا (ntfy, GitHub, ترجمة) بيروح عالشبكة دايماً
const C = 'sender-v12';
const FILES = ['./', 'index.html', 'app.js', 'preview.js', 'manifest.webmanifest', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icons/ya-ali-indigo.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(C).then((c) => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  // الشبكة أول (لتوصل التحديثات)، وإذا ما في نت: النسخة المحفوظة
  e.respondWith(fetch(e.request).then((r) => { const cp = r.clone(); caches.open(C).then((c) => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request)));
});
