import tailwindcss from '@tailwindcss/vite';
import adapterNode from '@sveltejs/adapter-node';
import type { Adapter } from '@sveltejs/kit';
import { sveltekit, type Config as KitConfig } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { copyFileSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';
import constants from '../config/constants.json' with { type: 'json' };
import type { Plugin } from 'vite';

/**
 * Pre-bundled dependencies revalidate in dev instead of being trusted for a
 * year (2026-09-15).
 *
 * Vite serves `node_modules/.vite/deps` as `max-age=31536000,immutable` under
 * `?v=<browserHash>`, and 7.1.5 derives that hash from the config, the lockfile
 * and the LIST of dependencies — not from what was bundled. A cache rebuilt
 * with the same list reuses every URL while its chunks differ, and a browser
 * holding old copies mixes them with new ones: two Svelte runtimes. Every load
 * of localhost:3000 died on first render with "Cannot read properties of
 * undefined (reading 'call')" in `get_next_sibling`, importing a chunk the
 * server answered 504 for, while a fresh browser profile loaded the same server
 * cleanly — no start script could clean it out, because the stale copy was in
 * the browser. `no-cache` keeps the ETag, so an unchanged file costs a 304.
 * `npm run ipad` is not exposed: a production build names files by content.
 */
function revalidateOptimizedDeps(): Plugin {
	return {
		name: 'looping:revalidate-optimized-deps',
		apply: 'serve',
		configureServer(server) {
			server.middlewares.use((req, res, next) => {
				if (req.url?.includes('/node_modules/.vite/deps/')) {
					const setHeader = res.setHeader.bind(res);
					res.setHeader = ((name: string, value: number | string | readonly string[]) =>
						setHeader(name, name.toLowerCase() === 'cache-control' ? 'no-cache' : value)) as typeof res.setHeader;
				}
				next();
			});
		}
	};
}

/**
 * No build into the folder Vamp's page server is serving while it serves it
 * (2026-11-11).
 *
 * `npm run ipad` builds into `.svelte-kit/output` and `vite preview` serves
 * it on the page port. Another `npm run build` there a minute later (another
 * session's) replaced every hashed file under it: the iPad, which had loaded
 * the page from the first build, asked for a file that was gone, the server
 * crashed on it, and Vamp for iPad sat at "Loading Vamp…". So a
 * build there is refused while the page port answers, unless it is the live
 * build itself (`VAMP_LIVE_BUILD=1`: scripts/staleness.mjs, `npm run rebuild`).
 * A build with its own folder (LOOPING_KIT_OUT_DIR, the demo) is not affected.
 */
function guardLiveBuild(): Plugin {
	return {
		name: 'looping:guard-live-build',
		apply: 'build',
		// The first thing that runs once a build really starts, before SvelteKit
		// clears the output folder. Not the `config` hook: `svelte-kit sync`
		// (npm install, npm run check, the gate) loads this config as a build
		// too, and it is safe while the iPad is being served.
		buildApp: {
			order: 'pre',
			async handler() {
				const env = process.env;
				if (env.LOOPING_KIT_OUT_DIR || env.VAMP_DEMO_BUILD === '1' || env.VAMP_LIVE_BUILD === '1') return;
				const port = constants.padLink.pagePort;
				if (!(await portAnswers(port))) return;
				throw new Error(
					`Vamp's page server (:${port}) is serving .svelte-kit/output, and a build there ` +
						`would pull files from under the iPad. Build into your own folder instead ` +
						`(LOOPING_KIT_OUT_DIR=.svelte-kit/<name> npm run build), or stop Vamp first.`
				);
			}
		}
	};
}

function portAnswers(port: number): Promise<boolean> {
	return new Promise((resolve) => {
		const socket = connect({ host: '127.0.0.1', port });
		const done = (up: boolean) => {
			socket.destroy();
			resolve(up);
		};
		socket.setTimeout(500, () => done(false));
		socket.once('connect', () => done(true));
		socket.once('error', () => done(false));
	});
}

/**
 * The demo's static output: the client bundle and a fallback page that boots
 * it on any path. What adapter-static does in SPA mode, without the
 * dependency.
 */
const demoAdapter = (out: string): Adapter => ({
	name: 'vamp-demo',
	async adapt(builder) {
		rmSync(out, { recursive: true, force: true });
		builder.writeClient(out);
		builder.writePrerendered(out);
		await builder.generateFallback(`${out}/index.html`);
	}
});

/**
 * The build a checkout serves with `vite preview` (npm run ipad), which reads
 * `<outDir>/output` itself, so there is no adapter output to write. It only
 * swaps SvelteKit's caching service worker for one that unregisters itself
 * and clears its caches, so an iPad never keeps an old build. (The PWA plugin
 * did this until its version 2 dropped the option.) No worker in dev either
 * way: one that serves app chunks cache-first pins stale JS there.
 */
const previewAdapter: Adapter = {
	name: 'vamp-preview',
	adapt(builder) {
		copyFileSync(
			fileURLToPath(new URL('./src/service-worker/unregister.js', import.meta.url)),
			`${builder.getClientDirectory()}/service-worker.js`
		);
	}
};

/** SvelteKit's configuration (svelte.config.js until SvelteKit 3). */
const kitConfig: KitConfig = {
	// Consult https://svelte.dev/docs/kit/integrations
	// for more information about preprocessors
	preprocess: vitePreprocess(),

	// Three builds. A checkout's own is `previewAdapter`. adapter-auto warned
	// on every build that it found no platform, which read as a failure to
	// anyone starting Vamp.
	// The installed app's standalone server (`scripts/build-server.mjs`,
	// installer.plan.md Phase 2) builds with adapter-node into `build/`.
	// The browser demo (`npm run demo:build`, ADR-502) is a static
	// single-page app in `build-demo/`: the client, and an `index.html`
	// fallback for every path. It has no server; `$lib/demo` answers the
	// socket and `/api/*` in the page.
	adapter:
		process.env.VAMP_SERVER_BUILD === '1'
			? adapterNode({ out: 'build' })
			: process.env.VAMP_DEMO_BUILD === '1'
				? demoAdapter('build-demo')
				: previewAdapter,
	// The pre-push gate (scripts/gate.sh) runs svelte-check, vitest and
	// the build at once. Each process writes generated files into
	// its outDir when it starts, so sharing one folder would let one read a file
	// another has just truncated. The gate syncs the default folder
	// once, then gives each its own under `.svelte-kit/`. Everything
	// else uses the default.
	// The demo never uses the default: `.svelte-kit/output` is what
	// `vite preview` serves the iPad, and a demo build there, with its
	// `/vamp/demo` base, answers 404 at `/` (2026-11-09).
	outDir:
		process.env.LOOPING_KIT_OUT_DIR ||
		(process.env.VAMP_DEMO_BUILD === '1' ? '.svelte-kit/demo-build' : '.svelte-kit'),
	// The demo is served from someone else's site (benjuodvalkis.com's
	// `/vamp/demo/`), so it takes that path as its base and registers no
	// service worker: one there would cache the demo on a site that
	// isn't Vamp's. Every other build is unchanged.
	...(process.env.VAMP_DEMO_BUILD === '1' && {
		paths: { base: (process.env.VAMP_DEMO_BASE ?? '') as '' | `/${string}` },
		serviceWorker: { register: false }
	}),
	// One generated file is outside outDir: `node_modules/$app/tsconfig.json`,
	// which `interface/tsconfig.json` extends. It names outDir in `rootDirs`,
	// so the gate's parallel steps would keep rewriting it under each other.
	// Naming the default folder in all of them leaves it unwritten after the
	// gate's first sync. (Only `./$types` imports read it; Vamp has none.)
	...(process.env.LOOPING_KIT_OUT_DIR && {
		typescript: {
			config: (config) => {
				config.compilerOptions.rootDirs = ['../..', '../../.svelte-kit/types'];
				return config;
			}
		}
	}),
	// The page never reads SvelteKit's `updated`, so it has no reason to ask
	// the server for a newer version every hour (SvelteKit 3's default).
	version: { pollInterval: 0 }
};

/** Tests that load the repo's CommonJS scripts or run ESLint: plain threads (see `projects`). */
const NODE_TOOL_TESTS = [
	'src/__tests__/unit/scripts/openLive.test.ts',
	'src/__tests__/unit/scripts/openMaxPatch.test.ts',
	'src/__tests__/unit/bridge/bridgeLintGate.test.ts'
];

export default defineConfig({
	// tsconfig.json's `paths` repeats these for TypeScript. They were
	// SvelteKit's `alias` option, which version 3 deprecates.
	resolve: {
		alias: {
			// SvelteKit 3 no longer provides `$lib`; declaring it keeps every
			// import as it was.
			$lib: fileURLToPath(new URL('./src/lib', import.meta.url)),
			// `$config` resolves to repo-root `config/` so deep components
			// can `import constants from '$config/constants.json'` instead
			// of climbing six levels of `../`. Code-quality audit follow-up.
			$config: fileURLToPath(new URL('../config', import.meta.url)),
			// The screenshot harness's mock surface and fixtures, which the
			// browser demo runs in the page (`$lib/demo`).
			$shot: fileURLToPath(new URL('../scripts/shot', import.meta.url))
		}
	},
	test: {
		// Point `svelte/reactivity` at its CLIENT build under vitest.
		//
		// The package ships `default: index-server.js`, where `SvelteMap` and
		// friends are plain non-reactive collections. Vitest matches `default`,
		// so every `SvelteMap` in the app — the whole v3 normalized store
		// included — was inert in tests and no test could observe a reactivity
		// regression. That is why audit item 24 survived a 1750-test suite:
		// the defect was a plain `Map` inside `$state` signalling nothing, and
		// swapping it for `SvelteMap` changed nothing *in tests* either.
		//
		// An alias rather than `resolve.conditions: ['browser']`: conditions
		// REPLACE the defaults, so `node` drops out and anything Node-targeting
		// (`ws` in the bridge tests) resolves to a browser stub. Measured: that
		// broke 5 test files. This is surgical.
		//
		// The bare `svelte` entry gets the same treatment (2026-09-07, the
		// first component render test — DrumRackCentralView.test.ts): its
		// `default` export is `index-server.js`, whose `mount()` throws
		// `lifecycle_function_unavailable`, so `@testing-library/svelte`
		// could not mount anything. Exact-match regex, deliberately — a plain
		// `'svelte'` key would also rewrite `svelte/internal/client`,
		// `svelte/store` and every other subpath.
		alias: [
			{
				find: 'svelte/reactivity',
				replacement: fileURLToPath(
					new URL('../node_modules/svelte/src/reactivity/index-client.js', import.meta.url)
				)
			},
			{
				find: /^svelte$/,
				replacement: fileURLToPath(
					new URL('../node_modules/svelte/src/index-client.js', import.meta.url)
				)
			}
		],
		// Two pools (2026-10-01). Worker threads replaced child processes on
		// 2026-09-25 (40.7 s -> 32.7 s); `vmThreads` goes further, 147 s ->
		// 87 s for the same 2862 tests on a 4-core cloud container, all
		// passing, three runs, two in shuffled file order. It keeps each
		// file in a fresh VM context (isolation as before) but reuses the
		// worker, so the import and environment setup that dominate this
		// suite are paid less often. A few tests load CommonJS scripts with
		// a shebang or run ESLint, which a VM context rejects ("Invalid or
		// unexpected token", "Invalid URL"): those stay on plain threads.
		// A test cannot call process.chdir() in a worker thread.
		projects: [
			{
				extends: true,
				test: { name: 'node-tools', include: NODE_TOOL_TESTS, pool: 'threads' }
			},
			{
				extends: true,
				test: {
					name: 'app',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: [...configDefaults.exclude, ...NODE_TOOL_TESTS],
					pool: 'vmThreads'
				}
			}
		],
		environment: 'jsdom',
		globals: true,
		setupFiles: ['src/__tests__/setup.ts'],
		coverage: {
			provider: 'v8',
			include: ['src/lib/**/*.{ts,svelte.ts}'],
			exclude: [
				'src/lib/**/*.d.ts',
				'src/lib/**/*.test.ts',
				'src/lib/**/*.spec.ts'
			],
			reporter: ['text', 'html']
		}
	},
	// Pre-bundled at server start rather than discovered by the first page
	// load. Measured 2026-09-26 on a fresh container: `devalue` (SvelteKit's
	// client imports it) was found mid-load, and vite answered with "optimized
	// dependencies changed. reloading" — a full page reload in the middle of the
	// first screenshot a dev-server capture takes (scripts/shot, stack.mjs).
	optimizeDeps: {
		include: ['devalue']
	},
	// `npm run ipad`'s page server (`preview:ipad`). It inherits `server`'s
	// host, allowed hosts and proxy; the port is the iPad's own.
	preview: {
		port: constants.padLink.pagePort
	},
	server: {
		host: '0.0.0.0',
		port: constants.http.interfacePort,
		// Any Mac's Bonjour name. Vite always answers to localhost and to any
		// IP address, which is how the iPad reaches it over USB-C or Wi-Fi.
		allowedHosts: ['.local'],
		// The page reaches the bridge through this server, on its own origin
		// (`osc.webSocket.path`), so the iPad has one address and one port to
		// reach. `vite preview` (npm run ipad) inherits this. The Origin header
		// goes through untouched, so the bridge's origin check still applies.
		proxy: {
			[constants.osc.webSocket.path]: {
				target: `ws://127.0.0.1:${constants.osc.webSocket.port}`,
				ws: true
			}
		},
		watch: {
			// Exclude large audio/preset directories from file watching to improve build performance
			ignored: [
				'../ableton/Presets/**',
				'../scripts/device-creation/templates/**',
				'../Samples/**',
				'../temp/**',
				'**/*.wav',
				'**/*.aif',
				'**/*.aiff',
				'**/*.flac',
				'**/*.mp3'
			]
		}
	},
	plugins: [
		guardLiveBuild(),
		revalidateOptimizedDeps(),
		tailwindcss(),
		sveltekit(kitConfig)
	],
	build: {
		rollupOptions: {
			// Exclude audio files from dependency analysis during build
			// (patterns, not a function: SvelteKit adds its own entries to the list).
			external: [/\.(wav|aif|flac|mp3)/, /\/ableton\/Presets\//, /\/scripts\/device-creation\/templates\//]
		}
	}
});
