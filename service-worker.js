const prefix = 'atelier-fitting-' + self.registration.scope;
const cacheName = prefix + 'r4';
const shell = ['./', './index.html', './server.js', './styles.css', './app.js', './vision.js',
  './catalog.json', './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './assets/demo/before.jpg',
  './assets/demo/after.jpg', './assets/type/dm-regular.ttf', './assets/type/instrument-regular.ttf',
  './assets/type/instrument-italic.ttf', './vendor/vision/vision_bundle.mjs',
  './assets/models/face_landmarker.task', './assets/models/portrait.tflite'];
for (const engine of ['vision_wasm_internal', 'vision_wasm_nosimd_internal']) {
  for (const ext of ['js','wasm']) shell.push('./vendor/vision/wasm/' + engine + '.' + ext);
}
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(cacheName);
  const response = await fetch('./catalog.json', {cache:'reload'});
  if (!response.ok) throw Error('Catalog unavailable');
  const {styles} = await response.json();
  const files = [...shell, ...styles.flatMap(style => [style.image, style.thumbnail])];
  await cache.addAll(files.map(path => new Request(path, {cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  const old = (await caches.keys()).filter(key => key === 'atelier-prototype-v1' || (key.startsWith(prefix) && key !== cacheName));
  await Promise.all(old.map(key => caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const hit = await cache.match(event.request);
    if (hit) return hit;
    return fetch(event.request);
  })());
});
