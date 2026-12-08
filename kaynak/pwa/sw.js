// Çok Ekstra Futbol: önce internetten, olmazsa son kaydedilen sayfadan aç
const C = 'cef-v2';
self.addEventListener('install', (e) => { self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
// Sayfa kapalıyken gol bildirimi: push boş gelir, metin bildirim servisinden alınır
self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let ev = [];
    try {
      const a = await (await caches.open('fs-push')).match('/fs-push-ayar'), ay = a ? await a.json() : null;
      if (ay) ev = (await (await fetch(`${ay.url}/son?id=${encodeURIComponent(ay.id)}`)).json()).ev || [];
    } catch (err) { /* metin alınamadı */ }
    const shown = (await self.registration.getNotifications()).map((n) => n.tag);
    const yeni = ev.filter((x) => !shown.includes('fs-' + x.eid + '-' + x.hg + '-' + x.ag)).slice(0, 3);
    if (!yeni.length) return self.registration.showNotification('⚽ Favori takımının maçında gelişme var', { tag: 'fs-genel', icon: 'ikon-192.png', badge: 'ikon-192.png' });
    await Promise.all(yeni.map((x) => self.registration.showNotification(
      x.kind === 'son' ? `🏁 Maç bitti: ${x.home} ${x.hg}-${x.ag} ${x.away}` : `⚽ GOL! ${x.by === 'h' ? x.home : x.away} attı`,
      { body: `${x.home} ${x.hg}-${x.ag} ${x.away}${x.clock && x.kind !== 'son' ? ' (' + x.clock + ')' : ''}`, tag: 'fs-' + x.eid + '-' + x.hg + '-' + x.ag, icon: 'ikon-192.png', badge: 'ikon-192.png' })));
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((cs) => { const c = cs.find((x) => 'focus' in x); return c ? c.focus() : self.clients.openWindow('./'); }));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const k = r.clone(); caches.open(C).then((c) => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request).then((m) => m || caches.match('./'))));
});
