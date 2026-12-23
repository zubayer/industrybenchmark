// Keeps a copy of the page on the device, so it opens without a connection. It never touches the progress.
// VERSION is a fingerprint of the files below. After changing one, run "npm run stamp": the tests fail until you do.
const VERSION = '68302cde6e7f';
const FILES = [
  './',
  'css/styles.css',
  'data/scenarios.json',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'js/bank.js',
  'js/charts.js',
  'js/csv.js',
  'js/decide.js',
  'js/main.js',
  'js/platform.js',
  'js/progress.js',
  'js/tools.js',
  'manifest.webmanifest',
];
const PREFIX = 'green-belt-test-picker-'; // other pages on the same address may keep caches of their own
const CACHE = PREFIX + VERSION;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.delete(name))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  const wanted = request.mode === 'navigate' ? './' : request;
  event.respondWith(caches.open(CACHE).then((cache) => cache.match(wanted, { ignoreSearch: true })).then((kept) => kept ?? fetch(request)));
});
