// Offline-first shell: the app, OpenCV.js and samples are cached after the first visit (weak networks).
const C = 'coinpeel-v9';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/ui.js', 'js/measure.js', 'js/claims.js', 'js/verify.js', 'js/peel.js', 'js/listing.js', 'js/tiny.js', 'js/tiny.json', 'js/tiny.onnx', 'js/head.json', 'js/labels.json', 'vendor/opencv.js', 'vendor/qrcode.js', 'assets/icon.svg'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(C).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
    if (res.ok && (new URL(e.request.url).origin === location.origin || /huggingface|jsdelivr/.test(e.request.url))) { const cp = res.clone(); caches.open(C).then((c) => c.put(e.request, cp)); }
    return res;
  })));
});
