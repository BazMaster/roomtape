/*
 * Keeps the whole app on the device. tools/offline.ts fills in the version and the
 * file list. A new version is stored next to the old one and waits. It starts only
 * when the page asks for it, so a running survey is never interrupted.
 */
const CACHE = 'roomtape-__VERSION__';
const FILES = JSON.parse('__FILES__');

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE).then((cache) =>
            // "reload" goes around the normal browser cache, which could still hold old files.
            cache.addAll(['./', ...FILES].map((file) => new Request(file, { cache: 'reload' }))),
        ),
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        (async () => {
            for (const name of await caches.keys()) {
                if (name.startsWith('roomtape-') && name !== CACHE) await caches.delete(name);
            }
            await self.clients.claim();
        })(),
    );
});

self.addEventListener('message', (event) => {
    if (event.data === 'take-over') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
    event.respondWith(
        (async () => {
            const cache = await caches.open(CACHE);
            // Every page address is the same single page.
            const stored = await cache.match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true });
            return stored ?? fetch(request);
        })(),
    );
});
