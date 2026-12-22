// @vitest-environment node
/**
 * The Places service against a scratch library (onboarding.plan.md §6, §10):
 * a first run, the sidebar's buttons, the catalogs in the browser's shapes,
 * the cache, and what a rename or a removed button does. The
 * disk source, with no Live database; the index reader has its own tests.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPlacesService, loadSource, type PlacesService } from '$lib/server/places/service';
import { newFolderButton } from '$lib/utils/sidebarButtons';
import { liveIndexFixture } from '../../../helpers/liveIndexFixture';

// `catalog.effectsPlace` per test; the rest of the config is the repo's.
let effectsPlace = '';
vi.mock('$lib/server/runtimeConfig', async (importOriginal) => {
	const real = await importOriginal<typeof import('$lib/server/runtimeConfig')>();
	return {
		...real,
		configSection: (key: string) => {
			const section = real.configSection(key) as Record<string, unknown>;
			return key === 'catalog' ? { ...section, effectsPlace } : section;
		}
	};
});

let root: string;

/** The first sidebar Place in the listing: Live's categories come before the Places. */
const firstPlace = (s: PlacesService) => s.listing().sources.find((x) => x.kind === 'place')!;
let service: PlacesService | null = null;

/** Make the sidebar show these folders and no others. */
function show(s: PlacesService, ...keys: string[]): void {
	for (const b of s.sidebar()) if (b.kind === 'folder' && !keys.includes(b.place)) s.changeSidebar({ op: 'remove', id: b.id });
	for (const key of keys) {
		if (s.sidebar().some((b) => b.kind === 'folder' && b.place === key)) continue;
		s.changeSidebar({ op: 'add', button: newFolderButton(`b-${key}`, { key, name: key.split('/').pop()!, role: null }) });
	}
}

function libraryCfg(places: Array<[string, string]>, userLibrary: string): void {
	const rows = places.map(([name, p], i) => `<UserFolderInfo Id="${i}" Path="${p}" DisplayName="${name}" IconName="" />`).join('\n');
	const dir = join(root, 'prefs', 'Live 12.4');
	mkdirSync(dir, { recursive: true });
	const file = join(dir, 'Library.cfg');
	writeFileSync(
		file,
		`<Ableton><ContentLibrary><LibraryProject><ProjectPath Value="${root}" /><ProjectName Value="${userLibrary}" /></LibraryProject>
		<UserFolderInfoList>${rows}</UserFolderInfoList></ContentLibrary></Ableton>`
	);
}

function preset(rel: string): void {
	const file = join(root, rel);
	mkdirSync(join(file, '..'), { recursive: true });
	// A gzipped-XML .adv would need zlib; an .aupreset with no identity reads as `unknown`, which is fine for shapes.
	writeFileSync(file, '<plist/>');
}

function make(): PlacesService {
	// These tests build from the disk; the repo's config may say `index`.
	vi.stubEnv('LOOPING_CATALOG_SOURCE', 'disk');
	service = createPlacesService({
		prefsDir: join(root, 'prefs'),
		sidebarFile: join(root, 'logs', 'sidebar.json'),
		cacheDir: join(root, 'cache'),
		liveDatabaseDir: null,
		// Not this Mac's plug-ins: reading the rig's 253 took 1.7 s a service,
		// and the restart test builds two, past vitest's 5 s under the gate.
		auDirs: []
	});
	return service;
}

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'places-service-'));
	mkdirSync(join(root, 'User Library'), { recursive: true });
	preset('Sidebar/Drum/Kits/Kit A.aupreset');
	preset('Sidebar/Drum/Samples/hit.wav');
	preset('Sidebar/Key/Piano/Grand.aupreset');
	preset('Desktop/stray.aupreset');
	libraryCfg(
		[
			['Drum', join(root, 'Sidebar', 'Drum')],
			['Key', join(root, 'Sidebar', 'Key')],
			['Desktop', join(root, 'Desktop')]
		],
		'User Library'
	);
});
afterEach(() => {
	effectsPlace = '';
	vi.unstubAllEnvs();
	service?.stop();
	service = null;
	rmSync(root, { recursive: true, force: true });
});

describe('PlacesService, disk source', () => {
	it('lists every folder Live names, and starts a new user with Sounds alone', () => {
		const s = make();
		const listing = s.listing();
		expect(listing.firstRun).toBe(true);
		expect(listing.sources.filter((x) => x.kind !== 'category').map((x) => `${x.kind}:${x.name}`)).toEqual(['place:Drum', 'place:Key', 'place:Desktop', 'user-library:User Library']);
		// Live's categories, every Pack as one source among them, ahead of the Places.
		expect(listing.sources.slice(0, 8).map((x) => `${x.kind}:${x.name}`)).toEqual(
			['Sounds', 'Drums', 'Instruments', 'Audio Effects', 'MIDI Effects', 'Max for Live', 'Clips', 'Packs'].map((n) => `category:${n}`)
		);
		expect(listing.sources.filter((x) => x.inSidebar).map((x) => x.key)).toEqual(['category:Sounds']);
		expect(s.sidebar()).toMatchObject([{ kind: 'folder', name: 'Sounds', patch: null }]);
		expect(existsSync(join(root, 'logs', 'sidebar.json'))).toBe(false);
		expect(s.indexJson().places).toEqual([]);
		// Onboarding's step 2: this checkout's Max devices folder is no Place of the scratch library.
		expect(listing.m4lDevices.path.endsWith('/Vamp Devices')).toBe(true);
		expect(listing.m4lDevices.place).toBeNull();
	});

	it('counts a Vamp Devices folder in the User Library as there, with no Place (ADR-501)', () => {
		mkdirSync(join(root, 'User Library', 'Vamp Devices'), { recursive: true });
		const m4l = make().listing().m4lDevices;
		expect(m4l.place).toBe('User Library');
		expect(m4l.path).toBe(join(root, 'User Library', 'Vamp Devices'));
		expect(m4l.exact).toBe(false);
	});

	it('a folder button builds the Place in the browser shapes, saves the list, ends the first run and bumps once', () => {
		const s = make();
		const v0 = s.currentVersion;
		const drum = firstPlace(s);
		s.changeSidebar({ op: 'add', button: newFolderButton('b1', { ...drum, role: null }) });
		expect(s.listing().firstRun).toBe(false);
		expect(existsSync(join(root, 'logs', 'sidebar.json'))).toBe(true);
		expect(s.currentVersion).toBe(v0 + 1);

		const index = s.indexJson();
		expect(index.places.map((p) => [p.id, p.name, p.source, p.file, p.samplesFile])).toEqual([['drum', 'Drum', 'place:Drum', 'drum.json', 'drum-samples.json']]);
		expect(index.metadata.version).toBe(s.currentVersion);
		const file = s.fileJson('drum.json') as { metadata: { placeId: string; source: string }; tree: { folders: Record<string, { external?: string; presets: unknown[] }> } };
		expect(file.metadata.placeId).toBe('drum');
		expect(file.metadata.source).toBe('disk');
		expect(Object.keys(file.tree.folders)).toEqual(['Kits', 'Samples']);
		expect(file.tree.folders.Samples.external).toBe('drum-samples.json');
		expect(file.tree.folders.Samples.presets).toEqual([]);
		const samples = s.fileJson('drum-samples.json') as { tree: { presets: Array<{ name: string; kind: string }> } };
		expect(samples.tree.presets.map((p) => [p.name, p.kind])).toEqual([['hit', 'sample']]);
		expect(s.fileJson('key.json')).toBeNull();
	});

	it('serves the cached build on a restart, and drops a Place whose button is removed', () => {
		const s = make();
		const [drum, key] = s.listing().sources.filter((x) => x.kind === 'place');
		show(s, drum.key, key.key);
		expect(s.indexJson().places.map((p) => p.id)).toEqual(['drum', 'key']);
		s.stop();

		const again = make();
		expect(again.indexJson().places.map((p) => p.id)).toEqual(['drum', 'key']);
		const before = again.currentVersion;
		show(again, key.key);
		expect(again.indexJson().places.map((p) => p.id)).toEqual(['key']);
		expect(again.currentVersion).toBe(before + 1);
		expect(again.fileJson('drum.json')).toBeNull();
	});

	it('a rebuild that comes out the same keeps the served catalog: same ETag, no version bump', () => {
		const s = make();
		const drum = firstPlace(s);
		show(s, drum.key);
		const v = s.currentVersion;
		const tag = s.fileTag('drum.json');
		// What Live's index write does on the index source: the stamp moves,
		// nothing in the Place changed. On the disk source the root's mtime does it.
		const later = new Date(Date.now() + 60_000);
		utimesSync(join(root, 'Sidebar', 'Drum'), later, later);
		(s as unknown as { rebuildUsed(why: string): boolean }).rebuildUsed('test');
		expect(s.currentVersion).toBe(v);
		expect(s.fileTag('drum.json')).toBe(tag);

		// A real change still rebuilds and bumps.
		preset('Sidebar/Drum/Kits/Kit B.aupreset');
		utimesSync(join(root, 'Sidebar', 'Drum'), new Date(Date.now() + 120_000), new Date(Date.now() + 120_000));
		(s as unknown as { rebuildUsed(why: string): boolean }).rebuildUsed('test');
		expect(s.currentVersion).toBe(v + 1);
		expect(s.fileTag('drum.json')).not.toBe(tag);
	});

	it('follows a preset moved deep inside a Place, though the Place folder itself is untouched', () => {
		const s = make();
		const drum = firstPlace(s);
		show(s, drum.key);
		const v = s.currentVersion;
		const top = join(root, 'Sidebar', 'Drum');
		const topTime = statSync(top).mtime;
		// Kits/Kit A moves into Kits/Old: only folders below the Place change.
		mkdirSync(join(top, 'Kits', 'Old'));
		renameSync(join(top, 'Kits', 'Kit A.aupreset'), join(top, 'Kits', 'Old', 'Kit A.aupreset'));
		utimesSync(top, topTime, topTime);
		(s as unknown as { rebuildUsed(why: string): boolean }).rebuildUsed('test');
		expect(s.currentVersion).toBe(v + 1);
		// The Place's tuning may reshape its folders; the moved file's path is the proof.
		const served = JSON.stringify(s.fileJson('drum.json'));
		expect(served).toContain(join('Kits', 'Old', 'Kit A.aupreset'));
		expect(served).not.toContain(join('Kits', 'Kit A.aupreset'));
	});

	it('follows a Place renamed in Live, and serves it under its new name', () => {
		const s = make();
		const drum = firstPlace(s);
		show(s, drum.key);
		libraryCfg([['Drums', join(root, 'Sidebar', 'Drum')]], 'User Library');
		// The poll is off in tests; a reload is what the poll would do.
		(s as unknown as { reload(why: string): void }).reload('test');
		expect(s.indexJson().places.map((p) => [p.id, p.name])).toEqual([['drums', 'Drums']]);
	});
});

describe('PlacesService, the sidebar', () => {
	it('tells every page of a change', () => {
		const s = make();
		const heard: string[] = [];
		s.subscribe((event) => heard.push(event));
		const drum = firstPlace(s);
		s.changeSidebar({ op: 'add', button: newFolderButton('b1', { ...drum, role: null }) });
		expect(heard).toEqual(['version', 'sidebar']);
		// A name says nothing about the catalog.
		s.changeSidebar({ op: 'edit', id: 'b1', set: { name: 'Kits' } });
		expect(heard).toEqual(['version', 'sidebar', 'sidebar']);
		s.changeSidebar({ op: 'remove', id: 'long gone' });
		expect(heard).toHaveLength(3);
		expect(s.sidebar().map((b) => b.name)).toEqual(['Sounds', 'Kits']);
	});

	it('marks a patch whose file is gone, and keeps it for when it is back', () => {
		const s = make();
		const drum = firstPlace(s);
		const fullPath = join(root, 'Sidebar', 'Drum', 'Kits', 'Kit A.aupreset');
		const patch = { name: 'Kit A', path: 'Kits/Kit A.aupreset', fullPath, type: '.aupreset', folder: ['Kits'] };
		s.changeSidebar({ op: 'add', button: { ...newFolderButton('b1', { ...drum, role: null }), patch } });
		const held = () => s.sidebar().flatMap((b) => (b.kind === 'folder' && b.id === 'b1' ? [b.patch] : []))[0];
		expect(held()).toEqual(patch);
		renameSync(fullPath, `${fullPath}.off`);
		expect(held()).toEqual({ ...patch, missing: true });
		s.changeSidebar({ op: 'edit', id: 'b1', set: { name: 'Kits' } });
		renameSync(`${fullPath}.off`, fullPath);
		expect(held()).toEqual(patch);
	});

	it('ends the first run on Finish setup alone', () => {
		const s = make();
		s.changeSidebar({ op: 'keep' });
		expect(s.listing().firstRun).toBe(false);
		expect(s.sidebar().map((b) => b.name)).toEqual(['Sounds']);
	});
});

describe("PlacesService, Live's categories", () => {
	it('builds a category from the index on a disk-source Mac; each item names its own root', () => {
		const dbDir = join(root, 'Live Database');
		mkdirSync(dbDir, { recursive: true });
		const f = liveIndexFixture(join(dbDir, 'Live-files-12300.db'));
		f.place(['Users', 'me', 'Packs', 'Drum Booth'], 'Drum Booth', 0);
		f.vfolder(1, 'Bass', ['Basses']);
		f.file(['Users', 'me', 'Packs', 'Drum Booth', 'Basses'], 'Sub.adv', { device_id: 'device:ableton:instr:Operator' });
		f.db.close();
		vi.stubEnv('LOOPING_CATALOG_SOURCE', 'disk');
		service = createPlacesService({
			prefsDir: join(root, 'prefs'),
			sidebarFile: join(root, 'logs', 'sidebar.json'),
			cacheDir: join(root, 'cache'),
			liveDatabaseDir: dbDir,
			auDirs: []
		});
		show(service, 'category:Sounds');
		const entry = service.indexJson().places.find((p) => p.name === 'Sounds')!;
		// No Place source: the browser keeps each item's own.
		expect(entry).toMatchObject({ id: 'sounds', path: '', totalItems: 1 });
		expect(entry.source).toBeUndefined();
		// Each sub-folder is a file of its own, read when it is opened.
		const file = service.fileJson('sounds.json') as { tree: { folders: Record<string, { external?: string }> } };
		expect(file.tree.folders.Bass.external).toBe('sounds~bass.json');
		const bass = service.fileJson('sounds~bass.json') as { tree: { presets: Array<Record<string, unknown>> } };
		// One root under Bass: its chain collapses, as a Place's single-child folders do.
		expect(bass.tree.presets[0]).toMatchObject({
			name: 'Sub',
			source: 'pack:Drum Booth',
			placePath: '/Users/me/Packs/Drum Booth'
		});
		// A preset read may open the category's roots, not the whole disk.
		expect(service.catalogRoots()).toEqual(['/Users/me/Packs/Drum Booth']);
	});

	it("builds a Collection from Live's tags; a Live device loads by class", () => {
		const dbDir = join(root, 'Live Database');
		mkdirSync(dbDir, { recursive: true });
		const f = liveIndexFixture(join(dbDir, 'Live-files-12300.db'));
		f.place(['Users', 'me', 'Packs', 'Drum Booth'], 'Drum Booth', 0);
		f.place(['Live.app', 'Builtin'], 'Built-in', 8);
		f.collect(f.file(['Users', 'me', 'Packs', 'Drum Booth', 'FX'], 'Crush.adv', { device_id: 'device:ableton:audiofx:Redux2' }), 4);
		f.collect(f.row(['Live.app', 'Builtin', 'Instruments'], 'Operator', 'dfld', 'device:ableton:instr:Operator'), 4);
		f.db.close();
		const cfg = join(root, 'prefs', 'Live 12.4', 'Library.cfg');
		writeFileSync(cfg, readFileSync(cfg, 'utf8').replace('</ContentLibrary>', '<LabelInfos><LabelInfo Uri="color:colors=4" DisplayName="Looper FX" /></LabelInfos></ContentLibrary>'));
		vi.stubEnv('LOOPING_CATALOG_SOURCE', 'disk');
		service = createPlacesService({
			prefsDir: join(root, 'prefs'),
			sidebarFile: join(root, 'logs', 'sidebar.json'),
			cacheDir: join(root, 'cache'),
			liveDatabaseDir: dbDir,
			auDirs: []
		});
		expect(service.listing().sources.find((x) => x.kind === 'collection')).toMatchObject({ key: 'collection:4', name: 'Looper FX' });
		show(service, 'collection:4');
		const entry = service.indexJson().places.find((p) => p.name === 'Looper FX')!;
		expect(entry).toMatchObject({ id: 'looper-fx', path: '', totalItems: 2 });
		expect(entry.source).toBeUndefined();
		const file = service.fileJson('looper-fx.json') as { tree: { presets: Array<Record<string, unknown>> } };
		expect(file.tree.presets.map((p) => [p.name, p.source])).toEqual([
			['Crush', 'pack:Drum Booth'],
			['Operator', 'native:Operator']
		]);
	});

	it('builds the categories in a process of its own, serving nothing new until it lands', async () => {
		const dbDir = join(root, 'Live Database');
		mkdirSync(dbDir, { recursive: true });
		const f = liveIndexFixture(join(dbDir, 'Live-files-12300.db'));
		f.place(['Users', 'me', 'Packs', 'Drum Booth'], 'Drum Booth', 0);
		f.vfolder(1, 'Bass', ['Basses']);
		f.file(['Users', 'me', 'Packs', 'Drum Booth', 'Basses'], 'Sub.adv', { device_id: 'device:ableton:instr:Operator' });
		f.db.close();
		vi.stubEnv('LOOPING_CATALOG_SOURCE', 'disk');
		service = createPlacesService({
			prefsDir: join(root, 'prefs'),
			sidebarFile: join(root, 'logs', 'sidebar.json'),
			cacheDir: join(root, 'cache'),
			liveDatabaseDir: dbDir,
			auDirs: [],
			categoriesInline: false
		});
		const landed = new Promise<void>((resolve) => service!.subscribe(() => service!.indexJson().places.some((p) => p.name === 'Sounds') && resolve()));
		show(service, 'category:Sounds');
		// The change returns at once; the build is in the child.
		expect(service.indexJson().places).toEqual([]);
		await landed;
		expect(service.indexJson().places.find((p) => p.name === 'Sounds')).toMatchObject({ totalItems: 1 });
	}, 30_000);

	it('serves every Pack as one button whose Packs are files of their own, read when opened', () => {
		const dbDir = join(root, 'Live Database');
		mkdirSync(dbDir, { recursive: true });
		const f = liveIndexFixture(join(dbDir, 'Live-files-12300.db'));
		f.place(['Users', 'me', 'Packs', 'Drum Booth'], 'Drum Booth', 0);
		f.file(['Users', 'me', 'Packs', 'Drum Booth', 'Kits'], 'Booth Kit.adg', { device_id: 'device:ableton:instr:DrumGroupDevice' });
		f.db.close();
		vi.stubEnv('LOOPING_CATALOG_SOURCE', 'disk');
		service = createPlacesService({
			prefsDir: join(root, 'prefs'),
			sidebarFile: join(root, 'logs', 'sidebar.json'),
			cacheDir: join(root, 'cache'),
			liveDatabaseDir: dbDir,
			auDirs: []
		});
		show(service, 'category:Packs');
		const top = service.fileJson('packs.json') as { tree: { folders: Record<string, { external?: string; presets: unknown[]; kinds?: Record<string, number> }> } };
		const stub = top.tree.folders['Drum Booth'];
		expect(stub).toMatchObject({ external: 'packs~drum-booth.json', presets: [], kinds: { 'drum-rack': 1 } });
		// The Pack's one folder (Kits) collapses into it, as a Place's single-child chains do.
		const part = service.fileJson('packs~drum-booth.json') as { tree: { presets: Array<Record<string, unknown>> } };
		expect(part.tree.presets[0]).toMatchObject({ name: 'Booth Kit', source: 'pack:Drum Booth' });
		expect(service.fileTag('packs~drum-booth.json')).not.toBe(service.fileTag('packs.json'));
		expect(service.fileTag('packs~nope.json')).toBeNull();
	});
});

describe('loadSource', () => {
	it('names a Place, the library or a Pack the way the surface reads it', () => {
		expect(loadSource({ kind: 'place', name: 'Drum' })).toBe('place:Drum');
		expect(loadSource({ kind: 'user-library', name: 'User Library' })).toBe('library');
		expect(loadSource({ kind: 'pack', name: 'Drum Booth' })).toBe('pack:Drum Booth');
	});
});

describe('PlacesService, the effects Place', () => {
	it('catalogs the effects Place with no button, flagged hidden; with one, it is on the rail too', () => {
		effectsPlace = 'Key';
		const s = make();
		const [drum, key] = s.listing().sources.filter((x) => x.kind === 'place');
		show(s, drum.key);
		expect(s.indexJson().places.map((p) => [p.id, p.effects ?? false, p.hidden ?? false])).toEqual([
			['drum', false, false],
			['key', true, true]
		]);
		expect(s.fileJson('key.json')).not.toBeNull();
		show(s, drum.key, key.key);
		expect(s.indexJson().places.find((p) => p.id === 'key')).toMatchObject({ effects: true, hidden: false });
	});

	it('saves the effects folder chosen in Settings over the config, and lists its files by name (ADR-498)', () => {
		preset('Sidebar/Key/Amps/Guitar.aupreset');
		const s = make();
		expect(s.listing().effectsPlace).toBe('');
		expect(s.setEffectsPlace('Nowhere')).toBeNull();
		const listing = s.setEffectsPlace('Key')!;
		expect(listing.effectsPlace).toBe('Key');
		const key = s.indexJson().places.find((p) => p.effects);
		expect(key).toMatchObject({ name: 'Key', hidden: true, source: 'place:Key' });
		expect(key?.devices).toMatchObject({ Guitar: 'Amps/Guitar.aupreset', Grand: 'Piano/Grand.aupreset' });
		// Saved on the Mac, beside the sidebar's buttons: a new service reads it back.
		service?.stop();
		expect(make().listing().effectsPlace).toBe('Key');
		// '' is Live's Audio Effects again, over a config that names a Place.
		effectsPlace = 'Drum';
		expect(service!.setEffectsPlace('')!.effectsPlace).toBe('');
	});

	it('finds the saved effects folder by its folder when Live names the Place differently', () => {
		preset('Sidebar/Key/Amps/Guitar.aupreset');
		const s = make();
		s.setEffectsPlace('Key');
		expect(JSON.parse(readFileSync(join(root, 'logs', 'effects.json'), 'utf8')).path).toBe(join(root, 'Sidebar', 'Key'));
		service?.stop();
		// Live 13 reads the rig's "+Effect" as its folder's name.
		libraryCfg(
			[
				['Drum', join(root, 'Sidebar', 'Drum')],
				['Keys Renamed', join(root, 'Sidebar', 'Key')],
				['Desktop', join(root, 'Desktop')]
			],
			'User Library'
		);
		const again = make();
		expect(again.listing().effectsPlace).toBe('Keys Renamed');
		expect(again.indexJson().places.find((p) => p.effects)?.devices).toMatchObject({ Guitar: 'Amps/Guitar.aupreset' });
	});

	it('names no effects Place by default on a Mac with no Live index', () => {
		const s = make();
		show(s, firstPlace(s).key);
		expect(s.indexJson().places.some((p) => p.effects)).toBe(false);
	});

	it("opens + Effect on Live's Audio Effects category by default, with a button or not", () => {
		const dbDir = join(root, 'Live Database');
		mkdirSync(dbDir, { recursive: true });
		const f = liveIndexFixture(join(dbDir, 'Live-files-12300.db'));
		f.place(['Users', 'me', 'Packs', 'Drum Booth'], 'Drum Booth', 0);
		f.file(['Users', 'me', 'Packs', 'Drum Booth', 'FX'], 'Crush.adv', { device_id: 'device:ableton:audiofx:Redux2' });
		f.db.close();
		vi.stubEnv('LOOPING_CATALOG_SOURCE', 'disk');
		service = createPlacesService({
			prefsDir: join(root, 'prefs'),
			sidebarFile: join(root, 'logs', 'sidebar.json'),
			cacheDir: join(root, 'cache'),
			liveDatabaseDir: dbDir,
			auDirs: []
		});
		show(service, firstPlace(service).key);
		expect(service.indexJson().places.find((p) => p.effects)).toMatchObject({ name: 'Audio Effects', hidden: true, totalItems: 1 });
		show(service, firstPlace(service).key, 'category:Audio Effects');
		expect(service.indexJson().places.find((p) => p.effects)).toMatchObject({ name: 'Audio Effects', hidden: false });
	});
});
