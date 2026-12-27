/**
 * The Places service: the browser's catalog, built on the Mac while it runs
 * and served over `/api/places/*` (onboarding.plan.md §3, §6, §9). It replaced
 * the build-time `interface/static/data/places/` on 2026-09-26.
 *
 * What it holds, for the whole server process:
 * - **Live's library** (`liveLibrary.ts`): every sidebar Place, the User
 *   Library and the installed Packs, re-read when `Library.cfg` changes.
 * - **The sidebar's buttons** (`sidebar.ts`, ADR-579), saved in
 *   `logs/sidebar.json`: a folder one of them shows is cataloged, and no other.
 * - **One catalog per folder in the sidebar**, in the shape the browser has read since
 *   the browser-places cutover (`index.json`, `<id>.json`,
 *   `<id>-samples.json`), built from Live's index (`indexScan.ts`) when
 *   `catalog.source` is `index` and the index can be read, else from the disk
 *   scan (`diskScan.ts`). Kept in memory, and on disk under
 *   `scripts/.cache/places/` so a restart serves at once.
 * - **A version**, bumped on every change a client should refetch for, and
 *   pushed over `/api/places/events` (server-sent events).
 *
 * **Freshness.** A 2 s poll of three mtimes — `Library.cfg`, the index's
 * `-wal` (what Live's indexer writes while it runs) and the sidebar's file —
 * decides when to rebuild. The sidebar's folders are rebuilt, the others never
 * read. A watch on each one's folder (`folderWatch.ts`) rebuilds too, so a
 * disk build follows a move anywhere inside it without waiting on Live.
 * Until a new catalog is ready the last one keeps being served.
 *
 * **Staying fast (§9).** Nothing here reaches Live's thread. An index build of
 * a Place is a single `ancestors` join; the thumbnails, the one slow part of
 * the disk scan, are baked in the background after the catalog is up, from
 * the same cache the script used, and the version bumps once they are in.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { spawn, type ChildProcess } from 'node:child_process';
import { homedir, setPriority } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { logger } from '$lib/utils/logger';
import { categoryForFolderName, folderSlug, type PlaceAliasMap } from '$lib/utils/presetPath';
import type { KindCounts } from '$lib/utils/placeKinds';
import { configPath, configSection, dataDir, devicesDir, runtimeConstants } from '../runtimeConfig';
import { childScript } from '../childScript';
import { DEFAULT_PREFS_DIR, librarySources, readLiveLibrary, type LibrarySource, type LiveLibrary } from './liveLibrary';
import { newestLibraryCfg } from '../libraryCfg';
import { readSidebar, seedSidebar, sidebarMtime, starterPatch, writeSidebar } from './sidebar';
import { applySidebarChange } from '$lib/utils/sidebarButtons';
import type { DefaultPatch, SidebarButton, SidebarChange } from '$lib/types/sidebar';
import {
	SAMPLES_FOLDER,
	aliasMapFrom,
	installedAuComponents,
	loadKindCache,
	saveKindCache,
	scanPlace,
	tidyEffectsPlace,
	shapePlace,
	type AuComponent,
	type KindCache,
	type PlaceFolder,
	type PlaceItem,
	type PlaceTuning
} from './diskScan';
import { FolderWatch, folderTreeStamp } from './folderWatch';
import { findLiveDatabase, indexRowsFingerprint, indexRowsOf, openIndex, placeFileId, scanIndexPlace, type IndexHandle } from './indexScan';
import { MANIFEST_NAME, readManifest } from './placesManifest';
import { readEffectsChoice, writeEffectsChoice, type EffectsChoice } from './effectsChoice';
import { CATEGORY_ROLES, PACKS_SOURCE, type LiveCategory } from './categoryScan';

/** Where + Effect opens when `catalog.effectsPlace` names no Place. */
const EFFECTS_CATEGORY: LiveCategory = 'Audio Effects';
import { CategoryScans } from './categoryScans';
import { collectionRoots, collectionStamp, scanCollection } from './collectionScan';

/** How deep the Packs button nests (`catalog.places.Packs.maxFolderDepth` overrides): the Pack, then its own folders. */
const PACKS_DEPTH = 4;
import { bakeThumbnails } from './audioThumbnailCache';

/** How the effects Place is drawn (`tidyEffectsPlace`): 3, every preset on one screen in its folder's section (2026-10-26; 2 as on disk, 1 grouped by kind). */
const EFFECTS_LAYOUT = 3;

/**
 * Bump when the scan writes something new into a catalog: the cache stamp
 * otherwise holds only what the build read, so a catalog cached by older code
 * would be served as it was. 2: items carry `tags` and `device`; 3: tags
 * borrowed by name too; 4: a Live preset tinted by its device; 5: Genres and
 * Keyword tags too (all 2026-10-28); 6: the Packs button's Packs as
 * parts of their own; 7: a device's folder (`dfld`) read as a folder (both
 * 2026-10-31); 8: a disk scan's Live presets carry `device` too (2026-11-16).
 */
const CATALOG_FORMAT = 8;

export type CatalogSource = 'index' | 'disk';

/** One folder's catalog, as the browser reads it. */
export interface BuiltCatalog {
	key: string;
	id: string;
	name: string;
	path: string;
	icon: string;
	role: string | null;
	source: CatalogSource;
	/** What the build read; a rebuild is skipped while it holds. */
	stamp: string;
	builtAt: string;
	ms: number;
	tree: PlaceFolder;
	/** The Samples subtree, served as `<id>-samples.json`; the tree holds a stub. */
	samples: PlaceFolder | null;
	kinds: KindCounts;
	totalItems: number;
	/** Whether the thumbnail bake has run over this build. */
	baked: boolean;
	/** A Live category's roots (the User Library, the Packs): the folders its items may be read from. */
	roots?: string[];
	/**
	 * Top-level folders served as files of their own (`<id>~<slug>.json`),
	 * fetched when opened: the Packs button's Packs, 30 MB together on the
	 * rig. The tree holds an `external` stub for each, its `kinds` kept.
	 */
	parts?: Record<string, PlaceFolder>;
	/** The parts whose thumbnails are in (a part is baked once a client opens it). */
	partsBaked?: string[];
	/** A fingerprint of what the build produced, before thumbnails: a rebuild that matches it changed nothing. */
	content?: string;
}

/** One stretch of a bake pass: a catalog's tree, or one opened part of it. */
interface BakeUnit {
	c: BuiltCatalog;
	label: string;
	folders: PlaceFolder[];
	done: () => void;
}

export interface PlacesListing {
	firstRun: boolean;
	version: number;
	/**
	 * This checkout's `Vamp Devices`, and the sidebar Place through
	 * which the surface reaches it (onboarding.plan.md §7, step 2): the Place
	 * of that exact folder when there is one, else a Place that holds it
	 * (the surface finds a path through any Place), else null.
	 */
	m4lDevices: { path: string; place: string | null; exact: boolean };
	/** The source in use for new builds, and why the index is not, if it is not. */
	source: CatalogSource;
	indexState: { ok: boolean; note: string; file: string | null };
	sources: Array<
		LibrarySource & {
			/** Whether a sidebar button shows it. */
			inSidebar: boolean;
			id: string | null;
			role: string | null;
			totalItems: number | null;
		}
	>;
	libraryCfg: string | null;
	/** The effects folder's sidebar name, '' for Live's Audio Effects (ADR-498). */
	effectsPlace: string;
}

export interface PlacesIndexJson {
	metadata: { generatedAt: string; sidebarRoot: string; source: string; totalItems: number; version: number };
	places: Array<{
		id: string;
		/** `LibrarySource.key`, which the sidebar's buttons name their folder by. */
		key: string;
		name: string;
		path: string;
		icon: string;
		role: string | null;
		/** The load source of every item; absent for a Live category, whose items each name their own. */
		source?: string;
		file: string;
		samplesFile?: string;
		totalItems: number;
		kinds: KindCounts;
		/** The effects Place (`catalog.effectsPlace`): where + Effect opens the browser. */
		effects?: boolean;
		/** Cataloged as the effects Place alone: no sidebar button shows it. */
		hidden?: boolean;
		/**
		 * The effects Place's files by name (without the extension), each the
		 * path inside the Place: how the app finds its own effects there
		 * (ADR-498). Absent on a Live category.
		 */
		devices?: Record<string, string>;
	}>;
	aliases: PlaceAliasMap;
}

const POLL_MS = 2000;

/** What a client should read again: the catalogs (`version`), or the sidebar's buttons. */
export type PlacesEvent = 'version' | 'sidebar';


/** Where the service reads and writes; the defaults are the checkout's, tests pass their own. */
export interface PlacesServiceOptions {
	/** Live's preferences folder (`Library.cfg` under it). */
	prefsDir?: string;
	/** The sidebar's buttons (`sidebar.ts`). The effects folder's choice is kept beside it. */
	sidebarFile?: string;
	/** The effects folder chosen in Settings (`effectsChoice.ts`). */
	effectsFile?: string;
	/** The cache folder (`places/`, the kind and peaks caches). */
	cacheDir?: string;
	/** Live's database folder; null for none. */
	liveDatabaseDir?: string | null;
	/** Whether to poll for changes (off in tests). */
	poll?: boolean;
	/** The AU component folders to read the installed plug-ins from; the system's by default. */
	auDirs?: string[];
	/**
	 * Build Live's categories on this thread instead of in a child process
	 * (`scripts/scan-categories.ts`). Tests and tools, which want the catalog
	 * when `changeSidebar` returns; the server never does.
	 */
	categoriesInline?: boolean;
}

export function defaultLiveDatabaseDir(): string | null {
	const dir = configPath('liveDatabaseDir');
	if (!dir) return null;
	return dir.startsWith('~/') ? join(homedir(), dir.slice(2)) : dir;
}
function keyHash(key: string): string {
	return createHash('sha1').update(key).digest('hex').slice(0, 16);
}

interface CatalogTuning {
	maxFolderDepth: number;
	flattenFolders: string[];
	keepNestingFolders: string[];
	role?: string | null;
}

function tuningFor(name: string): CatalogTuning {
	const catalog = configSection<{ maxFolderDepth?: number; places?: Record<string, PlaceTuning> }>('catalog');
	const t = catalog.places?.[name] ?? {};
	return {
		maxFolderDepth: t.maxFolderDepth ?? catalog.maxFolderDepth ?? 2,
		flattenFolders: t.flattenFolders ?? [],
		keepNestingFolders: t.keepNestingFolders ?? [],
		role: t.role
	};
}

/** A folder's track role: its tuning's, else what its name says. */
function roleOf(s: Pick<LibrarySource, 'kind' | 'name' | 'path'>): string | null {
	const { role } = tuningFor(s.name);
	if (role !== undefined) return role;
	if (s.kind === 'category') return CATEGORY_ROLES[s.name as LiveCategory] ?? null;
	if (s.kind === 'collection') return null;
	return categoryForFolderName(s.name) ?? categoryForFolderName(basename(s.path));
}

/** The card palette: `vendors.brands` by brand, and `vendors.devices` as `device:<Live's name>`. */
function brandColors(): Record<string, string | undefined> {
	const vendors = configSection<Record<string, Record<string, { color?: string }>>>('vendors');
	const entries = (section: Record<string, { color?: string }> | undefined, prefix = '') =>
		Object.entries(section ?? {}).map(([k, v]) => [`${prefix}${k}`, v?.color] as const);
	return Object.fromEntries([...entries(vendors.brands), ...entries(vendors.devices, 'device:')]);
}

/**
 * `catalog.source` in the config, `disk` unless it says `index` (the rig's
 * config says `index` since §10's checks passed). The environment
 * variable `LOOPING_CATALOG_SOURCE` overrides it for a session, so another
 * Mac can run the index without editing the rig's config.
 */
function preferredSource(): CatalogSource {
	const env = process.env.LOOPING_CATALOG_SOURCE;
	if (env === 'index' || env === 'disk') return env;
	const s = configSection<{ source?: string }>('catalog').source;
	return s === 'index' ? 'index' : 'disk';
}

/** The `source` a load names for items of this folder (protocol 3.11.0): `place:<name>`, `library` or `pack:<name>`. */
export function loadSource(s: Pick<LibrarySource, 'kind' | 'name'>): string {
	if (s.kind === 'user-library') return 'library';
	return `${s.kind}:${s.name}`;
}

function totalOf(kinds: KindCounts): number {
	return Object.values(kinds).reduce((a, b) => a + (b ?? 0), 0);
}

export class PlacesService {
	private readonly prefsDir: string;
	private readonly sidebarFile: string;
	/** The Places ticked in Settings before the sidebar was a list of buttons; only read. */
	private readonly ticksFile: string;
	private readonly effectsFile: string;
	private effectsChoice: EffectsChoice | null = null;
	private readonly cacheDir: string;
	private readonly dbDir: string | null;
	private readonly polls: boolean;
	private lib: LiveLibrary;
	private sources: LibrarySource[] = [];
	private buttons: readonly SidebarButton[] = [];
	/** The folders the buttons show, by source key. */
	private used = new Set<string>();
	/** Nobody has set the sidebar up on this Mac. */
	private firstRun = true;
	private sidebarMtimeMs = 0;
	private catalogs = new Map<string, BuiltCatalog>();
	private ids = new Map<string, string>();
	private version = 1;
	private listeners = new Set<(event: PlacesEvent) => void>();
	private timer: ReturnType<typeof setInterval> | null = null;
	private started = false;
	private indexState: { ok: boolean; note: string; file: string | null } = { ok: false, note: 'not read yet', file: null };
	private au: Map<string, AuComponent> | null = null;
	private readonly auDirs: string[] | undefined;
	private kindCache: KindCache | null = null;
	private lastDbStamp = '';
	/** Watches the sidebar's folders while the service polls (`folderWatch.ts`). */
	private folderWatch: FolderWatch | null = null;
	/** Each watched folder's `folderTreeStamp`, kept until the watch says it changed. */
	private treeStamps = new Map<string, string>();
	private rebuildQueued = false;
	/** Whether this rebuild pass scanned a Place (rather than finding every one current). */
	private scanned = false;
	private baking = false;
	private bakeChild: ChildProcess | null = null;
	private aliasCache: { file: string; mtimeMs: number; aliases: PlaceAliasMap } | null = null;
	/** Live's categories and the Packs button as read from the index (`categoryScans.ts`). */
	private readonly categoryScans: CategoryScans;
	/** The parts a client has read (`<key>\t<file>`): those are baked. */
	private openedParts = new Set<string>();

	constructor(opts: PlacesServiceOptions = {}) {
		this.prefsDir = opts.prefsDir ?? DEFAULT_PREFS_DIR;
		this.sidebarFile = opts.sidebarFile ?? join(dataDir('logs'), 'sidebar.json');
		// Beside it, so a test's own folder holds its own.
		this.ticksFile = join(dirname(this.sidebarFile), 'places.json');
		this.effectsFile = opts.effectsFile ?? join(dirname(this.sidebarFile), 'effects.json');
		this.effectsChoice = readEffectsChoice(this.effectsFile);
		this.cacheDir = opts.cacheDir ?? dataDir('cache');
		this.auDirs = opts.auDirs;
		this.dbDir = opts.liveDatabaseDir === undefined ? defaultLiveDatabaseDir() : opts.liveDatabaseDir;
		this.polls = opts.poll ?? true;
		this.categoryScans = new CategoryScans({
			cacheDir: this.cacheDir,
			auDirs: this.auDirs,
			inline: opts.categoriesInline ?? false,
			colors: brandColors,
			packsWanted: () => this.sources.some((x) => x.kind === 'category' && x.name === PACKS_SOURCE && this.used.has(x.key)),
			onLanded: (why) => this.rebuildUsed(why)
		});
		this.lib = readLiveLibrary(this.prefsDir);
	}

	private catalogCacheDir(): string {
		return join(this.cacheDir, 'places');
	}

	/** Read everything once and start the freshness poll. Safe to call twice. */
	start(): void {
		if (this.started) return;
		this.started = true;
		if (this.polls) {
			this.folderWatch = new FolderWatch((roots) => {
				for (const r of roots) this.treeStamps.delete(r);
				this.rebuildUsed('folder changed');
			});
		}
		this.reload('start');
		if (!this.polls) return;
		this.timer = setInterval(() => this.poll(), POLL_MS);
		// Never keep the process alive for the poll alone.
		(this.timer as { unref?: () => void }).unref?.();
	}

	stop(): void {
		this.bakeChild?.kill();
		this.categoryScans.stop();
		if (this.timer) clearInterval(this.timer);
		this.timer = null;
		this.folderWatch?.close();
		this.folderWatch = null;
		this.treeStamps.clear();
		this.started = false;
	}

	subscribe(listener: (event: PlacesEvent) => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	private bump(why: string): void {
		this.version += 1;
		logger.debug('places: version bump', { component: 'places', version: this.version, why });
		this.tell('version');
	}

	private tell(event: PlacesEvent): void {
		for (const l of this.listeners) {
			try {
				l(event);
			} catch {
				// A listener that throws is a closed stream whose cancel has
				// not run yet; it goes when it does (`events/+server.ts`).
			}
		}
	}

	get currentVersion(): number {
		return this.version;
	}

	// --- the library and the sidebar ----------------------------------------

	private readSources(): void {
		this.sources = librarySources(this.lib);
		// Ids: the name's slug, numbered on a clash, in list order — the rule
		// the catalog script used, so `place:drum` stays `place:drum`. The
		// Places take theirs before Live's categories, which the list puts
		// first: a Place named "Drums" keeps `drums` and the category numbers.
		// Live's Collections come last of all, so neither moves for one.
		const used = new Set<string>();
		this.ids.clear();
		const order = (s: LibrarySource) => (s.kind === 'collection' ? 2 : s.kind === 'category' ? 1 : 0);
		const placesFirst = [...this.sources].sort((a, b) => order(a) - order(b));
		for (const s of placesFirst) {
			let id = folderSlug(s.name) || 'place';
			for (let n = 2; used.has(id); n++) id = `${folderSlug(s.name)}-${n}`;
			used.add(id);
			this.ids.set(s.key, id);
		}
	}

	private readSidebarFile(): void {
		this.sidebarMtimeMs = sidebarMtime(this.sidebarFile);
		const saved = readSidebar(this.sidebarFile);
		const { buttons, firstRun } = saved
			? { buttons: saved, firstRun: false }
			: seedSidebar({
					sources: this.sources,
					ids: this.ids,
					roleOf,
					ticksFile: this.ticksFile,
					sidebarFile: this.sidebarFile,
					sidebarRoot: configPath('sidebarRoot')
				});
		this.buttons = buttons;
		this.firstRun = firstRun;
		this.used = new Set(buttons.flatMap((b) => (b.kind === 'folder' ? [b.place] : [])));
	}

	private reload(why: string): void {
		this.lib = readLiveLibrary(this.prefsDir);
		this.readSources();
		this.readSidebarFile();
		this.rebuildUsed(why);
	}

	/** Whether `Library.cfg` moved since it was read: a stat, not a parse. */
	private cfgChanged(): boolean {
		const file = newestLibraryCfg(this.prefsDir);
		if (file !== this.lib.cfgFile) return true;
		if (!file) return false;
		try {
			return statSync(file).mtimeMs !== this.lib.cfgMtimeMs;
		} catch {
			return true;
		}
	}

	private poll(): void {
		try {
			const sidebarChanged = sidebarMtime(this.sidebarFile) !== this.sidebarMtimeMs;
			const dbChanged = this.dbStamp() !== this.lastDbStamp;
			if (this.cfgChanged()) {
				this.reload('Library.cfg changed');
				return;
			}
			if (sidebarChanged) {
				this.readSidebarFile();
				this.rebuildUsed('sidebar changed');
				this.tell('sidebar');
				return;
			}
			// Live's indexer writes whenever a file lands in a folder it watches,
			// the sidebar's included, so an index write is the signal for a
			// disk rebuild too: the disk stamp carries it (`buildOne`).
			if (dbChanged) this.rebuildUsed('index written');
		} catch (err) {
			logger.warn('places: poll failed', { component: 'places', err: String(err) });
		}
	}

	private dbStamp(): string {
		const db = this.dbDir ? findLiveDatabase(this.dbDir) : null;
		return db ? `${db.file}:${db.mtimeMs}:${db.walMtimeMs}` : '';
	}

	// --- building ------------------------------------------------------------

	private ensureScanContext(): { au: Map<string, AuComponent>; colors: Record<string, string | undefined> } {
		if (!this.au) {
			const t = Date.now();
			this.au = installedAuComponents(this.auDirs);
			logger.info('places: AU components read', { component: 'places', count: this.au.size, ms: Date.now() - t });
		}
		return { au: this.au, colors: brandColors() };
	}

	private openIndexOrNull(): IndexHandle | null {
		const db = this.dbDir ? findLiveDatabase(this.dbDir) : null;
		if (!db) {
			this.indexState = { ok: false, note: `no Live-files-*.db in ${this.dbDir ?? 'paths.liveDatabaseDir'}`, file: null };
			return null;
		}
		try {
			const h = openIndex(db.file);
			this.indexState = { ok: true, note: '', file: db.file };
			return h;
		} catch (err) {
			this.indexState = { ok: false, note: String(err), file: db.file };
			return null;
		}
	}

	/**
	 * The effects folder's sidebar name: the choice saved in Settings
	 * (ADR-498), else `catalog.effectsPlace`; '' is Live's Audio Effects.
	 */
	effectsPlaceName(): string {
		const choice = this.effectsChoice;
		if (!choice) return configSection<{ effectsPlace?: string }>('catalog').effectsPlace ?? '';
		// The Place by its saved name, else by its folder under whatever name
		// Live gives it now: Live 13 reads the rig's "+Effect" as its folder's
		// own name, "Audio-Midi Effects", and every effect file went missing
		// from the palette (2026-11-20).
		const places = this.sources.filter((s) => s.kind !== 'category' && s.kind !== 'collection');
		if (!choice.place || places.some((s) => s.name === choice.place)) return choice.place;
		return places.find((s) => choice.path && s.path === choice.path)?.name ?? choice.place;
	}

	/**
	 * Whether a source is the effects Place, the one + Effect opens and the
	 * app's own effects are found in: the Place `effectsPlaceName` names (by
	 * its sidebar name), else Live's Audio Effects category (Ben,
	 * 2026-10-31). It is cataloged in the sidebar or not.
	 */
	private isEffectsPlace(s: Pick<LibrarySource, 'name' | 'kind'>): boolean {
		const name = this.effectsPlaceName();
		if (name) return s.name === name && s.kind !== 'category' && s.kind !== 'collection';
		return s.kind === 'category' && s.name === EFFECTS_CATEGORY;
	}

	/** Rebuild every folder in the sidebar (and the effects Place) whose stamp changed, drop the rest, bump once. Returns whether anything changed. */
	private rebuildUsed(why: string): boolean {
		const t0 = Date.now();
		const wanted = this.sources.filter((s) => s.present && (this.used.has(s.key) || this.isEffectsPlace(s)));
		let changed = false;
		for (const key of [...this.catalogs.keys()]) {
			if (!wanted.some((s) => s.key === key)) {
				this.catalogs.delete(key);
				changed = true;
			}
		}
		const source = preferredSource();
		// A Live category or Collection is only ever built from the index, whatever the Places use.
		const needsIndex = source === 'index' || wanted.some((s) => s.kind === 'category' || s.kind === 'collection');
		let index: IndexHandle | null = null;
		if (needsIndex) index = this.openIndexOrNull();
		this.lastDbStamp = this.dbStamp();
		const ctx = wanted.length ? this.ensureScanContext() : null;
		try {
			for (const s of wanted) {
				const id = this.ids.get(s.key)!;
				const built =
					s.kind === 'category'
						? this.buildCategory(s, id, index, ctx!)
						: s.kind === 'collection'
							? this.buildCollection(s, id, index, ctx!)
							: this.buildOne(s, id, source === 'index' ? index : null, ctx!);
				if (built) {
					this.catalogs.set(s.key, built);
					changed = true;
				}
			}
		} finally {
			index?.db.close();
		}
		// Only a pass that scanned can have taught the kind cache anything; it is
		// 13 MB on the rig, too much to rewrite on every poll.
		if (this.kindCache && this.scanned) saveKindCache(join(this.cacheDir, 'places-kind-cache.json'), this.kindCache);
		this.scanned = false;
		logger.info('places: catalogs ready', {
			component: 'places',
			why,
			wanted: wanted.length,
			source,
			indexOk: this.indexState.ok,
			ms: Date.now() - t0
		});
		// Watch what a disk build reads: a Place's own folder, never Live's
		// categories or Collections, which come from the index alone.
		this.folderWatch?.set(wanted.filter((s) => s.kind !== 'category' && s.kind !== 'collection' && s.path).map((s) => s.path));
		if (changed) this.bump(why);
		this.scheduleBake();
		return changed;
	}

	/** The disk-cache file for a Place's catalog. */
	private cacheFile(key: string): string {
		return join(this.catalogCacheDir(), `${keyHash(key)}.json`);
	}

	private buildOne(s: LibrarySource, id: string, index: IndexHandle | null, ctx: { au: Map<string, AuComponent>; colors: Record<string, string | undefined> }): BuiltCatalog | null {
		const tuning = tuningFor(s.name);
		const role = roleOf(s);
		// The stamp: what the build read. An index build carries the index's
		// write stamp, so any index write rebuilds it (0.1 s for the rig's
		// seven). A disk build carries `diskStamp`, the newest folder mtime
		// anywhere in the Place, so a move deep inside it rebuilds; the folder
		// watch says when to walk again (`folderWatch.ts`, 0.2 s for the rig's
		// seven), so nothing walks while the folders are still. The Place's
		// name, icon and id are in it too, so a Place renamed in Live is served
		// under its new name.
		const effects = this.isEffectsPlace(s) ? (configSection<{ effectsHidden?: string[] }>('catalog').effectsHidden ?? []) : null;
		// The effects Place's layout rule is in it too, so a change to how the
		// Place is drawn rebuilds a catalog cached under the old one.
		// And the build's format: a change to what a scan writes into a catalog
		// (a new item field) rebuilds catalogs cached by the code before it.
		const identity = `${CATALOG_FORMAT}:${s.name}:${s.icon}:${id}:${s.path}:${JSON.stringify(tuning)}:${JSON.stringify(effects && { hidden: effects, layout: EFFECTS_LAYOUT })}`;
		// An index build is stamped with a fingerprint of the Place's own rows,
		// not the index's write time: Live writes its index every couple of
		// seconds while it runs, and rebuilding all seven Places on each write
		// held the server's only thread ~95% of the time (every iPad request
		// waited ~1.7 s behind it, 2026-09-29). Reading the rows costs ~0.1 s.
		const rootId = index ? placeFileId(index, s.path) : null;
		const rows = index && rootId !== null ? indexRowsOf(index, rootId) : null;
		const stamp = rows ? `index:${indexRowsFingerprint(rows)}:${identity}` : index ? `index:${this.lastDbStamp}:${identity}` : `disk:${identity}:${this.diskStamp(s.path)}`;
		const have = this.catalogs.get(s.key);
		if (have && have.stamp === stamp) return null;
		const cached = this.readCache(s.key, stamp);
		if (cached) return cached;

		const t = Date.now();
		this.scanned = true;
		let raw: PlaceFolder | null = null;
		let source: CatalogSource = 'disk';
		if (index) {
			if (rootId !== null) {
				try {
					if (!this.kindCache) this.kindCache = loadKindCache(join(this.cacheDir, 'places-kind-cache.json'));
					raw = scanIndexPlace(index, rootId, s.path, s.name, { ...ctx, kindCache: this.kindCache }, rows ?? undefined).tree;
					source = 'index';
				} catch (err) {
					logger.warn('places: index scan failed, using the disk', { component: 'places', place: s.name, err: String(err) });
					raw = null;
				}
			} else {
				logger.info('places: not in the index yet, using the disk', { component: 'places', place: s.name, path: s.path });
			}
		}
		if (!raw) {
			if (!this.kindCache) this.kindCache = loadKindCache(join(this.cacheDir, 'places-kind-cache.json'));
			const scanCtx = { kindCache: this.kindCache, newKindCache: this.kindCache, au: ctx.au, colors: ctx.colors, stats: { read: 0, reused: 0 } };
			raw = scanPlace(s.path, s.name, scanCtx);
			source = 'disk';
		}
		if (effects) raw = tidyEffectsPlace(raw, effects);
		const tree = shapePlace(raw, { maxFolderDepth: tuning.maxFolderDepth, flattenFolders: tuning.flattenFolders, keepNestingFolders: tuning.keepNestingFolders });
		return this.finishBuild(s, id, role, source, stamp, t, tree, have);
	}

	/**
	 * A Live category's catalog (`categoryScan.ts`): every category's tree
	 * comes from one read of the index, rebuilt only when the files under the
	 * User Library and the Packs changed. Null when nothing changed, or when
	 * there is no index to read (a category has no folder to scan).
	 */
	private buildCategory(s: LibrarySource, id: string, index: IndexHandle | null, ctx: { au: Map<string, AuComponent>; colors: Record<string, string | undefined> }): BuiltCatalog | null {
		if (!index) return null;
		const tuning = tuningFor(s.name);
		const packs = s.name === PACKS_SOURCE;
		if (packs && configSection<{ places?: Record<string, PlaceTuning> }>('catalog').places?.[s.name]?.maxFolderDepth === undefined) {
			tuning.maxFolderDepth = Math.max(tuning.maxFolderDepth, PACKS_DEPTH);
		}
		const role = roleOf(s);
		const indexStamp = this.categoryScans.stamp(index);
		const stamp = `category:${indexStamp}:${CATALOG_FORMAT}:${s.name}:${id}:${JSON.stringify(tuning)}`;
		const have = this.catalogs.get(s.key);
		if (have && have.stamp === stamp) return null;
		const cached = this.readCache(s.key, stamp);
		if (cached) return cached;

		// The trees come from a scan of the index at this stamp. Built in a child
		// process, the server keeps serving what it has (`have`) until it lands.
		if (this.categoryScans.kindCacheStale) {
			// The child added to the kind cache on disk: read it again rather than write the older copy over it.
			this.kindCache = null;
			this.categoryScans.kindCacheStale = false;
		}
		if (!this.kindCache) this.kindCache = loadKindCache(join(this.cacheDir, 'places-kind-cache.json'));
		const trees = this.categoryScans.trees(index, indexStamp, packs, { ...ctx, kindCache: this.kindCache });
		if (!trees) return null;
		if (trees.here) this.scanned = true;
		const t = Date.now();
		const shape = (raw: PlaceFolder) => shapePlace(raw, { maxFolderDepth: tuning.maxFolderDepth, flattenFolders: tuning.flattenFolders, keepNestingFolders: tuning.keepNestingFolders });
		// Each top-level folder is a file of its own, read when it is opened:
		// Drums is 14 MB whole, the Packs 30 MB (`finishBuild`'s parts).
		if (trees.packs) return this.finishBuild(s, id, role, 'index', stamp, t, shape(trees.packs.tree), have, trees.packs.roots, true);
		const raw = trees.categories!.trees.get(s.name as LiveCategory);
		if (!raw) return null;
		return this.finishBuild(s, id, role, 'index', stamp, t, shape(raw), have, trees.categories!.roots.map((r) => r.path), true);
	}

	/**
	 * One of Live's Collections (`collectionScan.ts`): its tagged rows, read
	 * here (a millisecond or two on the rig), rebuilt when the tags or the
	 * files under the User Library and the Packs changed. Each item names its
	 * own root, as a category's do; a Live device names its class.
	 */
	private buildCollection(s: LibrarySource, id: string, index: IndexHandle | null, ctx: { au: Map<string, AuComponent>; colors: Record<string, string | undefined> }): BuiltCatalog | null {
		if (!index) return null;
		const tuning = tuningFor(s.name);
		const role = roleOf(s);
		const stamp = `collection:2:${this.categoryScans.stamp(index)}:${collectionStamp(index)}:${CATALOG_FORMAT}:${s.name}:${id}:${JSON.stringify(tuning)}`;
		const have = this.catalogs.get(s.key);
		if (have && have.stamp === stamp) return null;
		const cached = this.readCache(s.key, stamp);
		if (cached) return cached;
		if (this.categoryScans.kindCacheStale) {
			this.kindCache = null;
			this.categoryScans.kindCacheStale = false;
		}
		if (!this.kindCache) this.kindCache = loadKindCache(join(this.cacheDir, 'places-kind-cache.json'));
		const t = Date.now();
		const n = Number(s.key.slice(s.key.indexOf(':') + 1));
		const scanned = scanCollection(index, n, s.name, { ...ctx, kindCache: this.kindCache }, collectionRoots(index, this.lib.places));
		this.scanned = true;
		logger.info('places: collection scanned', { component: 'places', name: s.name, rows: scanned.rows, skipped: scanned.skipped, ms: Date.now() - t });
		const tree = shapePlace(scanned.tree, { maxFolderDepth: tuning.maxFolderDepth, flattenFolders: tuning.flattenFolders, keepNestingFolders: tuning.keepNestingFolders });
		return this.finishBuild(s, id, role, 'index', stamp, t, tree, have, scanned.roots, true);
	}

	/** The catalog of a shaped tree; null when it is the one already held (its stamp is moved on). */
	private finishBuild(
		s: LibrarySource,
		id: string,
		role: string | null,
		source: CatalogSource,
		stamp: string,
		t: number,
		tree: PlaceFolder,
		have: BuiltCatalog | undefined,
		roots?: string[],
		split = false
	): BuiltCatalog | null {
		const kinds = tree.kinds ?? {};
		let parts: Record<string, PlaceFolder> | undefined;
		if (split) {
			parts = {};
			const folders: Record<string, PlaceFolder> = {};
			for (const [name, folder] of Object.entries(tree.folders)) {
				const slug = folderSlug(name) || 'part';
				let file = `${id}~${slug}.json`;
				for (let n = 2; parts[file]; n++) file = `${id}~${slug}-${n}.json`;
				parts[file] = folder;
				folders[name] = { ...folder, folders: {}, presets: [], external: file };
			}
			tree.folders = folders;
		}
		const samples = tree.folders[SAMPLES_FOLDER] ?? null;
		if (samples) {
			tree.folders = { ...tree.folders, [SAMPLES_FOLDER]: { ...samples, folders: {}, presets: [], external: `${id}-samples.json` } };
		}
		const built: BuiltCatalog = {
			key: s.key,
			id,
			name: s.name,
			path: s.path,
			icon: s.icon,
			role,
			source,
			stamp,
			builtAt: new Date().toISOString(),
			ms: Date.now() - t,
			tree,
			samples,
			kinds,
			totalItems: totalOf(kinds),
			baked: false,
			...(roots ? { roots } : {}),
			...(parts ? { parts } : {}),
			content: createHash('sha1').update(JSON.stringify([source, role, s.name, s.icon, id, tree, samples, parts ?? null])).digest('hex')
		};
		// Live writes its index for anything it indexes, a file on the Desktop
		// included, and every write rebuilds the sidebar's folders. One that comes
		// out the same keeps the catalog clients hold: its ETag, its
		// thumbnails, and no version bump (so no page re-reads 80 MB).
		if (have && have.content === built.content) {
			have.stamp = stamp;
			this.writeCache(have);
			logger.debug('places: rebuilt unchanged', { component: 'places', place: s.name, ms: Date.now() - t });
			return null;
		}
		logger.info('places: built', { component: 'places', place: s.name, source, items: built.totalItems, ms: built.ms });
		this.writeCache(built);
		return built;
	}

	/**
	 * What a disk build of `path` read: the newest folder mtime anywhere in
	 * it (`folderTreeStamp`), so a preset moved two folders down rebuilds the
	 * Place. Kept while the folder is watched, and walked again only once the
	 * watch reports a change; without a watch (the script, tests) walked each time.
	 */
	private diskStamp(path: string): string {
		if (!this.folderWatch) return folderTreeStamp(path);
		let stamp = this.treeStamps.get(path);
		if (stamp === undefined) {
			stamp = folderTreeStamp(path);
			this.treeStamps.set(path, stamp);
		}
		return stamp;
	}

	private readCache(key: string, stamp: string): BuiltCatalog | null {
		try {
			const file = this.cacheFile(key);
			if (!existsSync(file)) return null;
			const data = JSON.parse(readFileSync(file, 'utf8')) as BuiltCatalog;
			if (data.stamp !== stamp) return null;
			return data;
		} catch {
			return null;
		}
	}

	private writeCache(built: BuiltCatalog): void {
		try {
			mkdirSync(this.catalogCacheDir(), { recursive: true });
			const file = this.cacheFile(built.key);
			writeFileSync(`${file}.tmp`, JSON.stringify(built));
			renameSync(`${file}.tmp`, file);
		} catch (err) {
			logger.warn('places: cache write failed', { component: 'places', err: String(err) });
		}
	}

	/** Forget every built catalog and build again. */
	rebuild(): void {
		this.catalogs.clear();
		this.categoryScans.reset();
		try {
			for (const f of readdirSync(this.catalogCacheDir())) if (f.endsWith('.json')) unlinkSync(join(this.catalogCacheDir(), f));
		} catch {
			/* nothing cached */
		}
		this.rebuildUsed('forced');
	}

	// --- thumbnails, in the background ----------------------------------------

	/**
	 * What one bake pass works through: each catalog's own tree (and Samples)
	 * not baked yet, and each part a client has opened and that is not baked
	 * yet. A part waits to be opened: the Packs' 43,000 samples and Drums'
	 * 12,000 are no work until someone looks.
	 */
	private bakeUnits(): BakeUnit[] {
		const units: BakeUnit[] = [];
		for (const c of this.catalogs.values()) {
			if (!c.baked) {
				units.push({
					c,
					label: c.name,
					folders: [c.tree, ...(c.samples ? [c.samples] : [])],
					done: () => {
						c.baked = true;
					}
				});
			}
			for (const file of Object.keys(c.parts ?? {})) {
				if (!this.openedParts.has(`${c.key}\t${file}`) || c.partsBaked?.includes(file)) continue;
				units.push({
					c,
					label: `${c.name} ${c.parts![file].name}`,
					folders: [c.parts![file]],
					done: () => {
						c.partsBaked = [...(c.partsBaked ?? []), file];
					}
				});
			}
		}
		return units;
	}

	private scheduleBake(): void {
		const wave = (runtimeConstants().ui as { browser?: { audioWaveforms?: boolean } } | undefined)?.browser?.audioWaveforms;
		if (wave === false) return;
		if (this.baking) {
			this.rebuildQueued = true;
			return;
		}
		const pending = this.bakeUnits();
		if (!pending.length) return;
		this.baking = true;
		setTimeout(() => void this.bake(pending), 50);
	}

	private async bake(pending: BakeUnit[]): Promise<void> {
		// One bump for the whole pass, and only when a thumbnail was decoded:
		// a pass that reused every cached one changed nothing a page shows.
		let decoded = 0;
		const peaksCache = join(this.cacheDir, 'places-peaks-cache.json');
		const failureLog = join(this.cacheDir, 'places-peaks-failures.json');
		try {
			const itemsOf = (u: BakeUnit): PlaceItem[] => {
				const items: PlaceItem[] = [];
				const collect = (n: PlaceFolder) => {
					for (const p of n.presets) if (p.kind === 'sample' || p.kind === 'audio-clip') items.push(p);
					for (const child of Object.values(n.folders)) collect(child);
				};
				for (const f of u.folders) collect(f);
				return items;
			};
			// Decode in a low-priority process of its own, so a cold bake leaves
			// this server (and Live) responsive; the pass below then reads every
			// thumbnail back from the cache. Without the child it decodes here.
			const paths = [...new Set(pending.flatMap((u) => itemsOf(u).map((p) => p.fullPath)))];
			const t0 = Date.now();
			const child = paths.length ? await this.decodeInChild(paths, peaksCache, failureLog) : null;
			if (child?.stopped) return;
			if (child) {
				decoded += child.decoded;
				logger.info('places: thumbnails decoded in the background', { component: 'places', ...child, ms: Date.now() - t0 });
			}
			const touched = new Set<BuiltCatalog>();
			for (const u of pending) {
				if (this.catalogs.get(u.c.key) !== u.c) continue; // rebuilt meanwhile
				const items = itemsOf(u);
				if (items.length) {
					const t = Date.now();
					const stats = await bakeThumbnails(items, peaksCache, child ? undefined : failureLog, {
						log: (line) => logger.debug(line.trim(), { component: 'places' }),
						keepUnseen: true
					});
					const { failures: _failures, ...summary } = stats;
					logger.info('places: thumbnails baked', { component: 'places', place: u.label, ...summary, ms: Date.now() - t });
					decoded += stats.decoded;
				}
				if (this.catalogs.get(u.c.key) !== u.c) continue;
				u.done();
				touched.add(u.c);
			}
			for (const c of touched) this.writeCache(c);
			if (decoded > 0) this.bump(`thumbnails: ${decoded} decoded`);
		} catch (err) {
			logger.warn('places: thumbnail bake failed', { component: 'places', err: String(err) });
		} finally {
			this.baking = false;
			if (this.rebuildQueued) {
				this.rebuildQueued = false;
				this.scheduleBake();
			}
		}
	}

	/**
	 * Decode `paths` into the peaks cache in `scripts/bake-thumbnails.ts`, in
	 * a process of its own at low priority (`childScript`). Resolves the
	 * child's stats, or null when it could not run (no script, a crash), and
	 * the caller decodes in this process.
	 */
	private decodeInChild(paths: string[], cacheFile: string, failureLogFile: string): Promise<{ decoded: number; reused: number; tombstoned: number; total: number; stopped?: boolean } | null> {
		const job = join(this.cacheDir, 'places-bake-job.json');
		const run = childScript('bake-thumbnails', job);
		if (!run) return Promise.resolve(null);
		mkdirSync(this.cacheDir, { recursive: true });
		writeFileSync(job, JSON.stringify({ cacheFile, failureLogFile, paths }));
		return new Promise((resolve) => {
			const child = spawn(process.execPath, run.argv, {
				cwd: run.cwd,
				// stdin stays open for the child's life: it exits when this process does.
				stdio: ['pipe', 'pipe', 'pipe']
			});
			this.bakeChild = child;
			try {
				if (child.pid) setPriority(child.pid, 10);
			} catch {
				/* runs at normal priority */
			}
			let out = '';
			let err = '';
			child.stdout?.on('data', (d) => (out += d));
			child.stderr?.on('data', (d) => (err += d));
			const done = (stats: { decoded: number; reused: number; tombstoned: number; total: number; stopped?: boolean } | null) => {
				if (this.bakeChild === child) this.bakeChild = null;
				try {
					unlinkSync(job);
				} catch {
					/* already gone */
				}
				resolve(stats);
			};
			child.on('error', (e) => {
				logger.warn('places: the thumbnail process did not start; decoding here', { component: 'places', err: String(e) });
				done(null);
			});
			child.on('close', (code, signal) => {
				// Stopped with the server: nothing to decode here either.
				if (signal) return done({ decoded: 0, reused: 0, tombstoned: 0, total: 0, stopped: true });
				if (code !== 0) {
					logger.warn('places: the thumbnail process failed; decoding here', { component: 'places', code, err: err.slice(-500) });
					return done(null);
				}
				try {
					done(JSON.parse(out.trim().split('\n').pop() ?? ''));
				} catch {
					done(null);
				}
			});
		});
	}

	// --- what clients read ------------------------------------------------------

	private m4lDevices(): PlacesListing['m4lDevices'] {
		const path = devicesDir();
		const places = this.sources.filter((s) => s.kind === 'place');
		const exact = places.find((s) => s.path === path);
		if (exact) return { path, place: exact.name, exact: true };
		const holder = places.filter((s) => path.startsWith(`${s.path}/`)).sort((a, b) => b.path.length - a.path.length)[0];
		if (holder) return { path, place: holder.name, exact: false };
		// No Place: the copy in the User Library loads instead (ADR-501), as
		// the surface's `BrowserCache.root_path` finds it.
		const library = this.sources.find((s) => s.kind === 'user-library');
		const inLibrary = library ? join(library.path, 'Vamp Devices') : null;
		if (inLibrary && existsSync(inLibrary)) return { path: inLibrary, place: library!.name, exact: false };
		return { path, place: null, exact: false };
	}

	listing(): PlacesListing {
		return {
			firstRun: this.firstRun,
			version: this.version,
			m4lDevices: this.m4lDevices(),
			source: preferredSource(),
			indexState: this.indexState,
			libraryCfg: this.lib.cfgFile,
			effectsPlace: this.effectsPlaceName(),
			sources: this.sources.map((s) => {
				const c = this.catalogs.get(s.key);
				return {
					...s,
					inSidebar: this.used.has(s.key),
					id: this.ids.get(s.key) ?? null,
					role: roleOf(s),
					totalItems: c ? c.totalItems : null
				};
			})
		};
	}

	/**
	 * The sidebar's buttons (ADR-579), as a client draws them: a patch whose
	 * file is gone is marked, and a new user's first button has the patch
	 * picked for it as soon as its folder has been read.
	 */
	sidebar(): SidebarButton[] {
		const marked = (patch: DefaultPatch): DefaultPatch =>
			patch.fullPath.startsWith('/') && !existsSync(patch.fullPath) ? { ...patch, missing: true } : patch;
		return this.buttons.map((button) => {
			if (button.kind !== 'folder') return button;
			const b = button.folderPatches
				? { ...button, folderPatches: button.folderPatches.map((f) => ({ ...f, patch: marked(f.patch) })) }
				: button;
			if (b.patch) return { ...b, patch: marked(b.patch) };
			const c = b.starter && this.catalogs.get(b.place);
			return c ? { ...b, patch: starterPatch(Object.values(c.parts ?? c.tree.folders)) } : b;
		});
	}

	/** Change the sidebar, save it (the first save ends the first run) and catalog what it now shows. */
	changeSidebar(change: SidebarChange): SidebarButton[] {
		const next = applySidebarChange(this.buttons, change);
		// A button another device has already removed: nothing to save.
		if (next === this.buttons && change.op !== 'keep') return this.sidebar();
		const before = JSON.stringify([this.firstRun, [...this.used].sort()]);
		writeSidebar(this.sidebarFile, next);
		this.readSidebarFile();
		const listed = JSON.stringify([this.firstRun, [...this.used].sort()]) !== before;
		// The listing changed even when no catalog did (a folder that is not on
		// this Mac), so a rebuild that bumped nothing still bumps.
		if (listed && !this.rebuildUsed('sidebar saved')) this.bump('sidebar saved');
		this.tell('sidebar');
		return this.sidebar();
	}

	/**
	 * Save the effects folder (ADR-498): a Place's sidebar name, or '' for
	 * Live's Audio Effects. A name no Place has is refused (null).
	 */
	setEffectsPlace(name: string): PlacesListing | null {
		const place = this.sources.find((s) => s.name === name && s.kind !== 'category' && s.kind !== 'collection');
		if (name && !place) return null;
		writeEffectsChoice(this.effectsFile, name, place?.path);
		this.effectsChoice = place ? { place: name, path: place.path } : { place: name };
		if (!this.rebuildUsed('effects folder saved')) this.bump('effects folder saved');
		return this.listing();
	}

	/** The folders of every Place the browser has a catalog of: what a preset read may open (`/api/places/preset-params`). */
	catalogRoots(): string[] {
		return [...new Set(this.sources.filter((s) => this.catalogs.has(s.key)).flatMap((s) => this.catalogs.get(s.key)!.roots ?? [s.path]))];
	}

	/** Today's `index.json`: every cataloged folder, in Live's sidebar order. */
	indexJson(): PlacesIndexJson {
		const places = this.sources
			.filter((s) => this.catalogs.has(s.key))
			.map((s) => {
				const c = this.catalogs.get(s.key)!;
				return {
					id: c.id,
					key: s.key,
					name: c.name,
					path: c.path,
					icon: c.icon,
					role: c.role,
					...(s.kind === 'category' || s.kind === 'collection' ? {} : { source: loadSource(s) }),
					file: `${c.id}.json`,
					samplesFile: c.samples ? `${c.id}-samples.json` : undefined,
					totalItems: c.totalItems,
					kinds: c.kinds,
					...(this.isEffectsPlace(s)
						? { effects: true, hidden: !this.used.has(s.key), ...(s.kind === 'category' ? {} : { devices: devicesByName(c.tree, c.path) }) }
						: {})
				};
			});
		const sidebarRoot = configPath('sidebarRoot') ?? '';
		const aliases = this.aliases(sidebarRoot);
		return {
			metadata: {
				generatedAt: new Date().toISOString(),
				sidebarRoot,
				source: this.lib.cfgFile ? 'library-cfg' : 'folders',
				totalItems: places.reduce((a, p) => a + p.totalItems, 0),
				version: this.version
			},
			places,
			aliases
		};
	}

	/** The alias map from the copy's manifest, re-read only when the manifest changes (the rig's has ~90,000 entries). */
	private aliases(sidebarRoot: string): PlaceAliasMap {
		const none: PlaceAliasMap = { rules: [], exceptions: {} };
		if (!sidebarRoot) return none;
		const file = join(sidebarRoot, MANIFEST_NAME);
		let mtimeMs: number;
		try {
			mtimeMs = statSync(file).mtimeMs;
		} catch {
			return none;
		}
		if (this.aliasCache && this.aliasCache.file === file && this.aliasCache.mtimeMs === mtimeMs) return this.aliasCache.aliases;
		try {
			const aliases = aliasMapFrom(readManifest(sidebarRoot));
			this.aliasCache = { file, mtimeMs, aliases };
			return aliases;
		} catch {
			return none;
		}
	}

	/** The catalog a file name (`<id>.json`, `<id>-samples.json`) belongs to, or null. */
	private catalogOf(name: string): { c: BuiltCatalog; samples: boolean; part?: PlaceFolder } | null {
		for (const c of this.catalogs.values()) {
			const part = c.parts?.[name];
			if (part) return { c, samples: false, part };
		}
		const samples = name.endsWith('-samples.json');
		const id = samples ? name.slice(0, -'-samples.json'.length) : name.endsWith('.json') ? name.slice(0, -5) : '';
		if (!id) return null;
		const c = [...this.catalogs.values()].find((x) => x.id === id);
		if (!c || (samples && !c.samples)) return null;
		return { c, samples };
	}

	/**
	 * A validator for a file's current body, for the route's ETag: the build's
	 * stamp and whether its thumbnails are in, which is everything the body is
	 * made of. Null for a file that does not exist.
	 */
	fileTag(name: string): string | null {
		const hit = this.catalogOf(name);
		if (!hit) return null;
		// The content, not the stamp: an index write that changed nothing in the
		// Place moves the stamp and must not make every page re-download it.
		const part = hit.part ? `${name}:${!!hit.c.partsBaked?.includes(name)}` : '';
		return `"${keyHash(`${hit.c.content ?? hit.c.stamp}:${hit.c.builtAt}:${hit.c.baked}:${hit.samples}:${part}`)}"`;
	}

	/** `<id>.json`, `<id>-samples.json` or one of a catalog's parts (`<id>~<slug>.json`), or null. */
	fileJson(name: string): unknown | null {
		const hit = this.catalogOf(name);
		if (hit?.part) {
			// Opened: its samples are worth baking now.
			const opened = `${hit.c.key}\t${name}`;
			if (!this.openedParts.has(opened)) {
				this.openedParts.add(opened);
				this.scheduleBake();
			}
			return {
				metadata: { placeId: hit.c.id, name: hit.part.name, generatedAt: hit.c.builtAt },
				tree: { folders: hit.part.folders, presets: hit.part.presets, kinds: hit.part.kinds }
			};
		}
		const samples = name.endsWith('-samples.json');
		const id = samples ? name.slice(0, -'-samples.json'.length) : name.endsWith('.json') ? name.slice(0, -5) : '';
		if (!id) return null;
		const c = [...this.catalogs.values()].find((x) => x.id === id);
		if (!c) return null;
		if (samples) {
			if (!c.samples) return null;
			return {
				metadata: { placeId: c.id, name: `${c.name} ${SAMPLES_FOLDER}`, generatedAt: c.builtAt },
				tree: { folders: c.samples.folders, presets: c.samples.presets, kinds: c.samples.kinds }
			};
		}
		return {
			metadata: { placeId: c.id, name: c.name, path: c.path, role: c.role, generatedAt: c.builtAt, totalItems: c.totalItems, kinds: c.kinds, source: c.source },
			tree: { folders: c.tree.folders, presets: c.tree.presets }
		};
	}

	/** For the diff tool and tests: the built catalogs by key. */
	get built(): ReadonlyMap<string, BuiltCatalog> {
		return this.catalogs;
	}
}

// On `globalThis`, not the module: Vite's dev server re-evaluates a changed
// server module, and a second service would poll and build beside the first.
const SLOT = '__loopingPlacesService';

/** The one service of this process, started on first use (`hooks.server.ts` starts it at boot). */
export function placesService(): PlacesService {
	const g = globalThis as unknown as Record<string, PlacesService | undefined>;
	// The slot outlives a dev server's reload of this module, so one watcher
	// serves every request; but an instance of the class before an edit runs
	// the old code until a restart (2026-10-25: a running `npm run dev` never
	// cataloged the effects Place). A new class replaces it. In production the
	// module loads once, so this never fires.
	const held = g[SLOT];
	if (held && !(held instanceof PlacesService)) {
		(held as { stop?: () => void }).stop?.();
		g[SLOT] = undefined;
	}
	if (!g[SLOT]) {
		g[SLOT] = new PlacesService();
		g[SLOT].start();
	}
	return g[SLOT];
}

/** A service of its own, for tests and tools: nothing shared, no poll unless asked. */
export function createPlacesService(opts: PlacesServiceOptions): PlacesService {
	const s = new PlacesService({ poll: false, categoriesInline: true, ...opts });
	s.start();
	return s;
}

/**
 * The effects Place's files by name, each the path inside the Place (ADR-498):
 * the first of a name wins, in the order the catalog lists them.
 */
export function devicesByName(tree: PlaceFolder, placePath: string): Record<string, string> {
	const root = `${placePath.replace(/\/+$/, '')}/`;
	const out: Record<string, string> = {};
	const walk = (folder: PlaceFolder) => {
		for (const item of folder.presets) {
			if (!item.fullPath.startsWith(root)) continue;
			const name = item.fullPath.slice(item.fullPath.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '');
			if (!(name in out)) out[name] = item.fullPath.slice(root.length);
		}
		for (const sub of Object.values(folder.folders)) walk(sub);
	};
	walk(tree);
	return out;
}
