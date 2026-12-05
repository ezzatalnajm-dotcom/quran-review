// مراجعة الحفظ — Service Worker: يتيح العمل دون إنترنت مع وصول التحديثات تلقائيًا
const V = 'qr-v1';
const ROOT = self.registration.scope;

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(V)
      .then(c => c.addAll([ROOT, 'manifest.json', 'icon-192.png', 'icon-512.png'].map(u => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== V).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || r.headers.has('range')) return; // فحص التحديث (Range) يذهب للشبكة مباشرة
  const u = new URL(r.url);

  // صفحة التطبيق: الشبكة أولًا (لتصل التحديثات)، وإن تأخرت أو انقطعت فالنسخة المحفوظة
  if (r.mode === 'navigate') {
    const net = fetch(r).then(res => {
      if (res.ok) { const c = res.clone(); caches.open(V).then(x => x.put(ROOT, c)); }
      return res;
    });
    const slow = new Promise(ok => setTimeout(() => caches.match(ROOT).then(m => m && ok(m)), 4000));
    e.respondWith(Promise.race([net, slow]).catch(() => caches.match(ROOT)));
    return;
  }

  // ملفات التطبيق الأخرى: من الذاكرة فورًا مع تحديثها في الخلفية
  if (u.origin === self.location.origin) {
    e.respondWith(caches.open(V).then(c => c.match(r).then(m => {
      const f = fetch(r).then(res => { if (res.ok) c.put(r, res.clone()); return res; }).catch(() => m || Response.error());
      return m || f;
    })));
    return;
  }

  // خط أميري قرآن (Google Fonts): يُحفظ بعد أول تحميل
  if (/(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) {
    e.respondWith(caches.open(V).then(c => c.match(r).then(m => m || fetch(r).then(res => { c.put(r, res.clone()); return res; }))));
  }
});

// الضغط على الإشعار يفتح التطبيق (أو يعيد التركيز عليه إن كان مفتوحًا)
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const nm = (e.notification.data && e.notification.data.nm) || '';   // الذكر المقصود (مثل a.12)
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) { if ('focus' in c) { if (nm) { try { c.postMessage({ qrNm: nm }); } catch (x) {} } return c.focus(); } }
    return clients.openWindow(nm ? ROOT + '?nm=' + encodeURIComponent(nm) : ROOT);
  }));
});

// ===== إشعارات فورية (push) من السيرفر: تصل والتطبيق مقفول =====
const QP_PUB = 'BEk0-yoKoQagHMzO03sS9XUnt4O7QiWwQsKaHF1HAbsDHqUPgLSbAE3r-TkWpwJcsTIeWq68laSHW9g7Y0L8WlI';
const QP_STORE = 'https://script.google.com/macros/s/AKfycbyPHEcFYHXkiVI-8U9o1Qk88Od2VsDmd5m-tBZbup5F8uaVMtz62M1wA5zvI-_CAZg/exec';
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json(); } catch (x) {}
  e.waitUntil((async () => {
    const wins = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (wins.some(c => c.visibilityState === 'visible')) return; // التطبيق مفتوح أمامه: الصفحة تعرض التنبيه بنفسها
    const tag = d.tag || 'qr-push';
    const ex = await self.registration.getNotifications({ tag });
    if (ex.some(n => Date.now() - n.timestamp < 180000)) return; // ظهر للتو (من الصفحة نفسها)
    await self.registration.showNotification(d.title || 'مراجعة الحفظ', {
      body: d.body || '', icon: 'icon-192.png', badge: 'icon-192.png',
      tag, renotify: true, silent: false, vibrate: [200, 100, 200], lang: 'ar', dir: 'rtl',
      data: { url: ROOT }
    });
  })());
});
self.addEventListener('pushsubscriptionchange', e => {
  e.waitUntil((async () => {
    try {
      const u8 = s => { const p = '='.repeat((4 - s.length % 4) % 4), b = (s + p).replace(/-/g, '+').replace(/_/g, '/'), r = atob(b); return Uint8Array.from(Array.prototype.map.call(r, c => c.charCodeAt(0))); };
      const sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(QP_PUB) });
      await fetch(QP_STORE, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ action: 'sync', sub: sub.toJSON(), events: [] }) });
    } catch (x) {}
  })());
});
