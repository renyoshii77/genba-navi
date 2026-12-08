// 現場教育ナビ Service Worker：画面ファイルのみキャッシュ（データは常にサーバーから取得）
const CACHE = 'genba-navi-qa-v7-icons-20261208';
const FILES = ['./', './index.html', './supabase.js?v=2.120.0', './app.js', './backend-demo.js', './backend-supabase.js', './config.js', './manifest.webmanifest?v=20261208', './icon-192.png?v=20261208', './icon-512.png?v=20261208', './icon-maskable-512.png?v=20261208', './apple-touch-icon.png?v=20261208', './favicon.ico?v=20261208', './favicon-32.png?v=20261208', './favicon-16.png?v=20261208'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // Supabase等の通信はキャッシュしない
  e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(CACHE).then((x) => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});
