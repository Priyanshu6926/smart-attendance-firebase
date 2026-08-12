// Service Worker for Smart Attendance System
const CACHE_NAME = 'smart-attendance-v1';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/login.html',
  '/student.html',
  '/admin.html',
  '/css/style.css',
  '/js/toast.js',
  '/js/common.js',
  '/js/utils.js',
  '/js/constants.js',
  '/js/nav.js',
  '/js/theme.js'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll(STATIC_ASSETS);
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => {
      return Promise.all(
        keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  // Only cache GET requests for static assets, bypass Firestore / Auth APIs
  if (event.request.method !== 'GET' || event.request.url.includes('firestore.googleapis.com') || event.request.url.includes('identitytoolkit')) {
    return;
  }

  event.respondWith(
    caches.match(event.request).then(cached => {
      return cached || fetch(event.request).catch(() => {
        if (event.request.headers.get('accept')?.includes('text/html')) {
          return caches.match('/404.html');
        }
      });
    })
  );
});
