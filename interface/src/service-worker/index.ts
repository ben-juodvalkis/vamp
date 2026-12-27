import { version } from '$app/env';
import { assets, immutable } from '$app/manifest';
import { resolve } from '$app/paths';
import { self as sw } from '$app/service-worker';

const CACHE_NAME = `looping-cache-${version}`;
// The manifest's paths are relative to the base path; the fetch handler
// compares these with a request's absolute pathname.
const ASSETS: string[] = [...immutable, ...assets].map(({ path }) => resolve(path as ''));

// Install service worker and cache assets.
//
// `skipWaiting` is what makes a rebuild reachable from the iPad. By
// default a new worker installs and then *waits* until every client
// controlled by the old one is gone. A Home Screen PWA does not
// reliably reach that state on a normal relaunch, so without this the
// iPad keeps serving the previous build's bundle indefinitely and a
// fix looks like it never landed — the only cure being a force-quit
// from the app switcher.
//
// The trade-off, stated plainly: a page already open when a new
// worker activates keeps running the bundle it loaded, and the
// `activate` handler below drops the previous cache. If that page then
// lazy-loads a chunk it had not yet fetched, it goes to the network —
// where only the *new* build's hashed filenames exist. That window is
// not new (the old cache was dropped on activation before this too),
// it is short, and it closes on the next reload. Being one relaunch
// behind on every device is the worse failure for a rig that gets
// rebuilt between sets.
sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => sw.skipWaiting())
	);
});

// Activate service worker and clean up old caches
sw.addEventListener('activate', (event) => {
	event.waitUntil(
		caches.keys().then(async (keys) => {
			for (const key of keys) {
				if (key !== CACHE_NAME) await caches.delete(key);
			}
			sw.clients.claim();
		})
	);
});

// Fetch handler - network first, fallback to cache
sw.addEventListener('fetch', (event) => {
	if (event.request.method !== 'GET') return;

	const url = new URL(event.request.url);

	// The API goes straight to the server, never through this worker. A
	// worker whose fetch failed (a server restarted under it) answered
	// `/api/ws-auth` with its own "Offline" 503 while the server was
	// answering fine, and the page sat at "Waiting for Live" until the
	// worker was unregistered. A cached API answer is wrong anyway: an
	// auth proof or a catalog is only good live.
	if (url.origin !== sw.location.origin || url.pathname.startsWith('/api/')) return;

	// Cache-first for app assets
	if (ASSETS.includes(url.pathname)) {
		event.respondWith(
			caches.match(event.request).then((cached) => {
				return cached || fetch(event.request);
			})
		);
		return;
	}

	// Network-first for everything else
	event.respondWith(
		fetch(event.request)
			.then((response) => {
				// Cache successful responses
				if (response.ok) {
					const clone = response.clone();
					caches.open(CACHE_NAME).then((cache) => {
						cache.put(event.request, clone);
					});
				}
				return response;
			})
			.catch(() => {
				// Fallback to cache if network fails
				return caches.match(event.request).then((cached) => {
					if (cached) return cached;
					return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
				});
			})
	);
});
