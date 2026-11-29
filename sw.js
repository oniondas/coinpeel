// Offline-first shell: the app, OpenCV.js and samples are cached after the first visit (weak networks).
const C = 'coinpeel-v42';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/ui.js', 'js/measure.js', 'js/claims.js', 'js/verify.js', 'js/peel.js', 'js/listing.js', 'js/ar.js', 'js/agent.js', 'js/agent_demo.json', 'js/tiny.js', 'js/tiny.json', 'js/tiny.onnx', 'js/head.json', 'js/labels.json', 'vendor/opencv.js', 'vendor/qrcode.js', 'assets/icon.svg'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(C).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  // The page and its own code go network-first, so a new version shows on the next visit; the cache is the offline copy.
  if (u.origin === location.origin && (e.request.mode === 'navigate' || /\.(html|css|js|json|webmanifest)$/.test(u.pathname)) && !/vendor\//.test(u.pathname))
    return e.respondWith(fetch(e.request).then((res) => { if (res.ok) { const cp = res.clone(); caches.open(C).then((c) => c.put(e.request, cp)); } return res; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || Response.error())));
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
    if (res.ok && (new URL(e.request.url).origin === location.origin || /huggingface|jsdelivr|fonts\.g(oogleapis|static)\.com/.test(e.request.url))) { const cp = res.clone(); caches.open(C).then((c) => c.put(e.request, cp)); }
    return res;
  })));
});
