// 現場教育ナビ Service Worker：画面ファイルのみキャッシュ（データは常にサーバーから取得）
const CACHE = 'genba-navi-qa-v6';
const FILES = ['./', './index.html', './supabase.js?v=2.120.0', './app.js', './backend-demo.js', './backend-supabase.js', './config.js', './manifest.webmanifest', './icon.svg', './icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // Supabase等の通信はキャッシュしない
  e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(CACHE).then((x) => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});
