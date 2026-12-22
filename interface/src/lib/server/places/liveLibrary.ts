/**
 * Live's own record of its library (onboarding.plan.md §4): the Places in its
 * sidebar, its User Library and its installed Packs, read from the newest
 * `Library.cfg` (`../libraryCfg.ts` parses it). Every one can be
 * put in Vamp's own sidebar (`sidebar.ts`); one that is there is cataloged.
 *
 * Measured on this Mac on 2026-09-26 (Live 12.4.15b1, Live running): adding a
 * Place in Live's browser rewrote `Library.cfg` at once (09:49, Live still
 * running), and the index's `places` table listed the new Places, with their
 * files, within the minute. So the list can follow Live live, without a quit.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { decodeXmlEntities, libraryPlaces, newestLibraryCfg, type LivePlace } from '../libraryCfg';
import { LIVE_CATEGORIES, PACKS_SOURCE } from './categoryScan';

export type SourceKind = 'place' | 'user-library' | 'pack' | 'category' | 'collection';

/** One folder the browser can catalog: a sidebar Place, the User Library, or a Pack. */
export interface LibrarySource {
	/** Stable key: the kind and the absolute folder. The sidebar's buttons name their folder by it. */
	key: string;
	kind: SourceKind;
	/** The name Live shows. */
	name: string;
	/** Absolute folder. */
	path: string;
	/** Live's sidebar icon name, or ''. */
	icon: string;
	/** Whether the folder exists on this Mac right now (a Pack on an unmounted drive does not). */
	present: boolean;
}

export interface LiveLibrary {
	/** The `Library.cfg` read, or null when none was found. */
	cfgFile: string | null;
	/** Its mtime, for change detection. */
	cfgMtimeMs: number;
	/** The sidebar Places, in the sidebar's order. */
	places: LivePlace[];
	/** The User Library folder, or null. */
	userLibrary: string | null;
	/** The Packs folder, or null. */
	packsFolder: string | null;
	/** Installed Packs (`LibrarySliceInfo`), by name. */
	packs: Array<{ name: string; path: string }>;
	/** Live's Collections, the colored tags, by number and the name the user gave each. */
	collections: LiveCollection[];
}

/** One of Live's Collections: `files.colors` bit `n` in the index marks its members. */
export interface LiveCollection {
	n: number;
	name: string;
}

export const DEFAULT_PREFS_DIR = join(process.env.HOME ?? '', 'Library/Preferences/Ableton');

export function sourceKey(kind: SourceKind, path: string): string {
	return `${kind}:${path.replace(/\/+$/, '')}`;
}

/** The User Library folder a `Library.cfg` names (`ProjectPath` + `ProjectName`). */
export function userLibraryOf(xml: string): string | null {
	const project = /<LibraryProject\b[^>]*>([\s\S]*?)<\/LibraryProject>/.exec(xml);
	const dir = project && /<ProjectPath\s+Value="([^"]*)"/.exec(project[1]);
	const name = project && /<ProjectName\s+Value="([^"]*)"/.exec(project[1]);
	if (!dir || !name) return null;
	const p = posix.join(decodeXmlEntities(dir[1]), decodeXmlEntities(name[1]));
	return p.startsWith('/') ? p : null;
}

/** The installed Packs a `Library.cfg` lists (`LibrarySliceInfo`), in file order. */
export function packsOf(xml: string): Array<{ name: string; path: string }> {
	const packs: Array<{ name: string; path: string }> = [];
	for (const m of xml.matchAll(/<LibrarySliceInfo\b[^>]*>/g)) {
		const path = /\sPath="([^"]*)"/.exec(m[0]);
		if (!path) continue;
		const p = decodeXmlEntities(path[1]);
		if (!p.startsWith('/')) continue;
		const name = /\sDisplayName="([^"]*)"/.exec(m[0]);
		packs.push({ name: name ? decodeXmlEntities(name[1]) : posix.basename(p), path: p });
	}
	return packs;
}

/**
 * Live's Collections (`<LabelInfo Uri="color:colors=N" DisplayName=…>`),
 * in number order. Read whether or not Live's own sidebar shows them
 * (`IsEnabled`): the rig's seven are all hidden there (2026-10-31).
 */
export function collectionsOf(xml: string): LiveCollection[] {
	const out: LiveCollection[] = [];
	for (const m of xml.matchAll(/<LabelInfo\b[^>]*\sUri="color:colors=(\d+)"[^>]*>/g)) {
		const name = /\sDisplayName="([^"]*)"/.exec(m[0]);
		const n = Number(m[1]);
		if (!Number.isInteger(n) || n < 1 || n > 30) continue;
		out.push({ n, name: name && name[1] ? decodeXmlEntities(name[1]) : `Collection ${n}` });
	}
	return out.sort((a, b) => a.n - b.n);
}

export function packsFolderOf(xml: string): string | null {
	const m = /<PreferredFactoryPacksInstallationPath\s+Value="([^"]*)"/.exec(xml);
	const p = m ? decodeXmlEntities(m[1]) : '';
	return p.startsWith('/') ? p : null;
}

/** Parse one `Library.cfg`'s text. */
export function parseLiveLibrary(xml: string, cfgFile: string | null = null, cfgMtimeMs = 0): LiveLibrary {
	return {
		cfgFile,
		cfgMtimeMs,
		places: libraryPlaces(xml),
		userLibrary: userLibraryOf(xml),
		packsFolder: packsFolderOf(xml),
		packs: packsOf(xml),
		collections: collectionsOf(xml)
	};
}

/** Read the newest `Library.cfg` under `prefsDir`; an empty library when there is none. */
export function readLiveLibrary(prefsDir = DEFAULT_PREFS_DIR): LiveLibrary {
	const cfgFile = newestLibraryCfg(prefsDir);
	if (!cfgFile) return { cfgFile: null, cfgMtimeMs: 0, places: [], userLibrary: null, packsFolder: null, packs: [], collections: [] };
	try {
		const xml = readFileSync(cfgFile, 'utf8');
		return parseLiveLibrary(xml, cfgFile, statSync(cfgFile).mtimeMs);
	} catch {
		return { cfgFile, cfgMtimeMs: 0, places: [], userLibrary: null, packsFolder: null, packs: [], collections: [] };
	}
}

/**
 * Everything a sidebar button can show, in the order the + page lists them:
 * Live's categories in its sidebar order and then every installed Pack as
 * one source (`categoryScan.ts`; ADR-493: above the Places, Ben 2026-10-31),
 * then Live's Collections (`collectionScan.ts`), then the sidebar Places in Live's order, then the User Library. A category
 * or a Collection is no folder: its `path` is empty, and it is built only
 * from Live's index. A Collection is keyed by its number, so renaming it in
 * Live keeps its button.
 * The Packs are one source, not one each.
 */
export function librarySources(lib: LiveLibrary, exists: (p: string) => boolean = existsSync): LibrarySource[] {
	const out: LibrarySource[] = [];
	const seen = new Set<string>();
	const add = (kind: SourceKind, name: string, path: string, icon = '') => {
		const clean = path.replace(/\/+$/, '');
		const key = sourceKey(kind, clean);
		if (seen.has(key)) return;
		seen.add(key);
		out.push({ key, kind, name, path: clean, icon, present: exists(clean) });
	};
	for (const name of [...LIVE_CATEGORIES, PACKS_SOURCE]) {
		const key = sourceKey('category', name);
		out.push({ key, kind: 'category', name, path: '', icon: '', present: true });
	}
	for (const c of lib.collections) {
		out.push({ key: sourceKey('collection', String(c.n)), kind: 'collection', name: c.name, path: '', icon: '', present: true });
	}
	for (const p of lib.places) add('place', p.name, p.path, p.icon);
	if (lib.userLibrary) add('user-library', 'User Library', lib.userLibrary);
	return out;
}
