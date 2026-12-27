// @vitest-environment node
/**
 * The sidebar's list on the Mac (ADR-579): the file, what a request may ask,
 * and the list while nothing is saved, for a new user and for a Mac that had
 * ticks and default patches before there was one.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { PlaceFolder } from '$lib/server/places/diskScan';
import type { LibrarySource } from '$lib/server/places/liveLibrary';
import { parsePatch, parseSidebarChange, readSidebar, seedSidebar, starterPatch, writeSidebar } from '$lib/server/places/sidebar';
import type { AudioButton, DefaultPatch, FolderButton } from '$lib/types/sidebar';

const patch = (name: string): DefaultPatch => ({
	name,
	path: `Warm/${name}.adg`,
	fullPath: `/lib/Sidebar/Bass/${name}.adg`,
	type: '.adg',
	role: 'bass',
	source: 'place:Bass',
	placePath: '/lib/Sidebar/Bass',
	folder: ['Warm']
});
const bass: FolderButton = { id: 'b1', kind: 'folder', name: 'Bass', color: 'blue', place: 'place:/lib/Sidebar/Bass', folder: [], patch: patch('Sub') };
const mic: AudioButton = { id: 'b2', kind: 'audio', name: 'Mic', color: 'green', input: '1', effect: '' };

let sidebarFile: string;
let ticksFile: string;
beforeEach(() => {
	const logs = join(mkdtempSync(join(tmpdir(), 'sidebar-')), 'logs');
	sidebarFile = join(logs, 'sidebar.json');
	ticksFile = join(logs, 'places.json');
});
const save = (file: string, value: unknown) => {
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
};

describe('the file', () => {
	it('reads back what was written', () => {
		expect(readSidebar(sidebarFile)).toBeNull();
		writeSidebar(sidebarFile, [bass, mic]);
		expect(readSidebar(sidebarFile)).toEqual([bass, mic]);
		writeSidebar(sidebarFile, []);
		expect(readSidebar(sidebarFile)).toEqual([]);
	});

	it('keeps what an audio button slides out, without one that has no name (ADR-586)', () => {
		const di = { name: 'DI', input: '3/4', effect: 'bass' as const };
		save(sidebarFile, { version: 2, buttons: [{ ...mic, choices: [di, { input: '1' }, { name: 'Odd', effect: 'nope' }] }] });
		expect(readSidebar(sidebarFile)).toEqual([{ ...mic, choices: [di, { name: 'Odd', input: '', effect: '' }] }]);
		expect(parseSidebarChange({ op: 'edit', id: 'b2', set: { choices: [di] } })).toEqual({ op: 'edit', id: 'b2', set: { choices: [di] } });
	});

	it('never saves that a file was missing', () => {
		writeSidebar(sidebarFile, [{ ...bass, patch: { ...patch('Sub'), missing: true } }]);
		expect(readSidebar(sidebarFile)).toEqual([bass]);
	});

	it('leaves out what it cannot read, and a second button of the same id', () => {
		save(sidebarFile, { version: 2, buttons: [mic, null, { id: 'x' }, { ...bass, id: 'b2' }, { ...bass, color: 'mauve', patch: 3 }] });
		expect(readSidebar(sidebarFile)).toEqual([mic, { ...bass, color: 'grey', patch: null }]);
		for (const text of ['{"buttons": [', 'null', '{"defaults": {}}']) {
			save(sidebarFile, text);
			expect(readSidebar(sidebarFile)).toBeNull();
		}
	});
});

describe('parseSidebarChange', () => {
	it('takes each kind of change', () => {
		for (const change of [
			{ op: 'add', button: bass, before: null },
			{ op: 'add', button: mic, before: 'b1' },
			{ op: 'edit', id: 'b1', set: { name: 'Low', color: 'teal', folder: ['Warm'], patch: null } },
			{ op: 'edit', id: 'b2', set: { input: '3/4', effect: 'guitar' } },
			{ op: 'move', id: 'b1', before: 'b2' },
			{ op: 'remove', id: 'b1' },
			{ op: 'keep' }
		]) {
			expect(parseSidebarChange(change)).toEqual(change);
		}
	});

	it('says what is wrong with the rest', () => {
		for (const bad of [
			null,
			{ op: 'swap', id: 'b1' },
			{ op: 'move' },
			{ op: 'add', button: { ...bass, name: ' ' } },
			{ op: 'add', button: { ...bass, place: '' } },
			{ op: 'edit', id: 'b1', set: { name: '  ' } },
			{ op: 'edit', id: 'b1', set: { color: '#fff' } },
			{ op: 'edit', id: 'b1', set: { patch: { name: 'Sub' } } },
			{ op: 'edit', id: 'b2', set: { effect: 'toString' } }
		]) {
			expect(parseSidebarChange(bad)).toEqual(expect.any(String));
		}
	});

	it('cuts a name to what the narrowest sidebar can draw', () => {
		expect(parseSidebarChange({ op: 'edit', id: 'b1', set: { name: '  Everything Orchestral ' } })).toMatchObject({ set: { name: 'Everything Orche' } });
	});
});

describe('parsePatch', () => {
	it('keeps only what a load needs', () => {
		expect(parsePatch({ ...patch('Sub'), peaks: 'x'.repeat(500), tags: ['Dark'] })).toEqual(patch('Sub'));
		expect(parsePatch({ ...patch('Sub'), folder: undefined })?.folder).toEqual([]);
	});
	it('refuses anything without a name and a file', () => {
		for (const bad of [null, 'Sub', {}, { ...patch('Sub'), fullPath: 3 }, { ...patch('Sub'), name: '' }]) expect(parsePatch(bad)).toBeNull();
	});
});

describe('the list while nothing is saved', () => {
	const source = (key: string, kind: LibrarySource['kind'], path = ''): LibrarySource => ({ key, kind, name: key.split(/[/:]/).pop()!, path, icon: '', present: true });
	const sources = [
		source('category:Sounds', 'category'),
		source('place:/lib/Sidebar/Drum', 'place', '/lib/Sidebar/Drum'),
		source('place:/lib/Sidebar/Bass', 'place', '/lib/Sidebar/Bass'),
		source('place:/Users/me/Desktop', 'place', '/Users/me/Desktop')
	];
	const seed = (sidebarRoot?: string) =>
		seedSidebar({
			sources,
			ids: new Map(sources.map((s) => [s.key, s.name.toLowerCase()])),
			roleOf: (s) => ({ Drum: 'drum', Bass: 'bass' })[s.name] ?? null,
			ticksFile,
			sidebarFile,
			sidebarRoot
		});
	const names = (sidebarRoot?: string) => seed(sidebarRoot).buttons.map((b) => b.name);

	it("starts a new user with Live's own Sounds", () => {
		expect(seed()).toMatchObject({ firstRun: true, buttons: [{ kind: 'folder', name: 'Sounds', place: 'category:Sounds', starter: true }] });
		expect(existsSync(sidebarFile)).toBe(false);
	});

	it("keeps the rig's Places in Live's order, then Audio", () => {
		expect(names('/lib/Sidebar/')).toEqual(['Drum', 'Bass', 'Audio']);
		save(ticksFile, { version: 1, ticked: ['place:/Users/me/Desktop', 'place:/lib/Sidebar/Drum'] });
		expect(names('/lib/Sidebar')).toEqual(['Drum', 'Desktop', 'Audio']);
		expect(seed('/lib/Sidebar').firstRun).toBe(false);
	});

	it('carries the default patches and the inputs over', () => {
		save(ticksFile, { version: 1, ticked: ['place:/lib/Sidebar/Drum', 'place:/lib/Sidebar/Bass'] });
		save(sidebarFile, { defaults: { 'place:bass': patch('Sub') }, inputs: { guitar: '3/4' } });
		expect(seed().buttons).toMatchObject([
			{ name: 'Drum', color: 'pink', patch: null },
			{ name: 'Bass', color: 'blue', patch: patch('Sub') },
			{
				name: 'Audio',
				input: '',
				effect: '',
				choices: [
					{ name: 'Guitar', input: '3/4', effect: 'guitar' },
					{ name: 'Bass', input: '', effect: 'bass' },
					{ name: 'Mic', input: '', effect: '' }
				]
			}
		]);
	});

	it('gives each button the same id every time, so the first change finds it', () => {
		const ids = seed('/lib/Sidebar').buttons.map((b) => b.id);
		expect(seed('/lib/Sidebar').buttons.map((b) => b.id)).toEqual(ids);
		expect(new Set(ids).size).toBe(ids.length);
	});
});

describe('the patch a new user starts with', () => {
	const item = (name: string, over: object = {}) => ({ name, path: `${name}.adg`, fullPath: `/Core/${name}.adg`, type: '.adg', kind: 'instrument-rack', source: 'pack:Core Library', placePath: '/Core', ...over });
	const tree = (name: string, presets: object[], folders: Record<string, PlaceFolder> = {}) => ({ name, presets, folders }) as unknown as PlaceFolder;

	it("is one every Live has, whichever folder it is in, and opens on that folder", () => {
		const trees = [tree('Bass', [item('A Bass')]), tree('Piano & Keys', [], { Acoustic: tree('Acoustic', [item('Grand Piano')]) })];
		expect(starterPatch(trees)).toMatchObject({ name: 'Grand Piano', folder: ['Piano & Keys'], source: 'pack:Core Library' });
	});

	it('is otherwise the first instrument that plays, and none without one', () => {
		expect(starterPatch([tree('FX', [item('Whoosh', { kind: 'sample' }), item('Gone', { installed: false }), item('Lead')])])).toMatchObject({ name: 'Lead' });
		expect(starterPatch([tree('FX', [item('Whoosh', { kind: 'sample' })])])).toBeNull();
	});
});

it('folder patches are saved with their button, without any that are not one', () => {
	const kept = { path: ['Warm'], patch: patch('Sub') };
	const change = { op: 'edit', id: 'b1', set: { folderPatches: [kept, { path: [], patch: patch('Sub') }, { path: ['Hard'], patch: 3 }] } };
	expect(parseSidebarChange(change)).toEqual({ op: 'edit', id: 'b1', set: { folderPatches: [kept] } });
	writeSidebar(sidebarFile, [{ ...bass, folderPatches: [{ ...kept, patch: { ...kept.patch, missing: true } }] }]);
	expect(readSidebar(sidebarFile)).toEqual([{ ...bass, folderPatches: [kept] }]);
});
