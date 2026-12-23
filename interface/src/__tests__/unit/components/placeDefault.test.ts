/** A folder button's patch, loaded by the tap that opens the button (ADR-577): when, and onto which track. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const live = vi.hoisted(() => ({
	selected: 'tracks/2',
	empty: [] as number[],
	triggered: new Set<string>(),
	tracks: new Map<string, { preset?: string; slots: Map<string, unknown> }>()
}));
vi.mock('$lib/components/v6/browser/utils/presetLoader', () => ({ loadPresetWithVariant: vi.fn() }));
vi.mock('$lib/services/instrumentDisplayCoordinator.svelte', () => ({ instrumentDisplayCoordinator: { showInstrumentOn: vi.fn() } }));
vi.mock('$lib/services/trackPreparation', () => ({ NEW_TRACK_TARGET: 'new' }));
vi.mock('$lib/stores/v6/clipStateStore.svelte', () => ({ clipStateStore: { get emptyMidiTracks() { return live.empty; } } }));
vi.mock('$lib/stores/v6/selectedTrackStore.svelte', () => ({
	selectedTrackStore: { get selectedTrackPath() { return live.selected; } }
}));
vi.mock('$lib/stores/v6/triggeredSlotsStore.svelte', () => ({ triggeredSlotsStore: live.triggered }));
vi.mock('$lib/stores/v3/normalized.svelte', () => ({ v3Store: { tracks: live.tracks } }));
vi.mock('$lib/utils/logger', () => ({
	logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

import { PlaceDefault } from '$lib/components/v6/browser/placeDefault';
import { loadPresetWithVariant } from '$lib/components/v6/browser/utils/presetLoader';
import { instrumentDisplayCoordinator } from '$lib/services/instrumentDisplayCoordinator.svelte';
import { recentInstrumentsStore } from '$lib/stores/v6/recentInstrumentsStore.svelte';
import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';
import type { DefaultPatch } from '$lib/types/sidebar';
import { newFolderButton } from '$lib/utils/sidebarButtons';

const patch = (name: string): DefaultPatch => ({ name, path: name, fullPath: `/lib/${name}.adg`, type: '.adg', folder: ['Warm'] });
const load = vi.mocked(loadPresetWithVariant);
/** A button per folder given, or several on one: `sub: ['Bass', 'Sub']` is a button `sub` that shows Bass and loads Sub. */
const buttons = (of: Record<string, [string, string?]>) =>
	sidebarStore._resetForTests(
		Object.entries(of).map(([id, [name, loads]]) => ({
			...newFolderButton(id, { key: `place:/lib/${name}`, name, role: null }),
			patch: loads ? patch(loads) : null
		}))
	);
const BASS = { id: 'bass', vendorId: 'place:bass' };
const DRUM = { id: 'drum', vendorId: 'place:drum' };
const KEY = { id: 'key', vendorId: 'place:key' };
/** What each load asked for: the patch and its target. */
const loads = () => load.mock.calls.map(([preset, , , target]) => [preset.name, target]);
const settle = () => vi.advanceTimersByTimeAsync(0);
const failed = vi.fn();
let defaults: PlaceDefault;

function track(path: string, preset = '') {
	live.tracks.set(path, { preset, slots: new Map([[`${path}/slots/0`, {}]]) });
}

/** The store catches up with a landing: the track is there, selected, holding `name`. */
async function catchUp(path: string, name: string) {
	track(path, `/lib/${name}.adg`);
	live.selected = path;
	live.empty = [Number(path.split('/')[1])];
	await vi.advanceTimersByTimeAsync(5000);
}

beforeEach(() => {
	vi.useFakeTimers();
	live.selected = 'tracks/2';
	live.empty = [];
	live.triggered.clear();
	live.tracks.clear();
	track('tracks/2');
	recentInstrumentsStore.clear();
	load.mockReset().mockImplementation(async (_p, _v, _i, target) => (target === 'new' ? 'tracks/3' : target));
	failed.mockReset();
	buttons({ bass: ['Bass', 'Sub'], drum: ['Drum', 'Kit'], key: ['Key'] });
	defaults = new PlaceDefault(failed);
});
afterEach(() => vi.useRealTimers());

describe('where a default lands', () => {
	it('is a new track when the selected one holds a clip', async () => {
		expect(defaults.tap(BASS)).toMatchObject({ name: 'Sub', folder: ['Warm'] });
		await settle();
		expect(loads()).toEqual([['Sub', 'new']]);
	});

	it('is the selected track while that has no clip: another button replaces the sound just loaded', async () => {
		defaults.tap(BASS);
		await settle();
		await catchUp('tracks/3', 'Sub');
		defaults.tap(DRUM);
		await settle();
		expect(loads()).toEqual([['Sub', 'new'], ['Kit', 'tracks/3']]);
	});

	it('is the track it just made, before the store has it', async () => {
		defaults.tap(BASS);
		await settle();
		defaults.tap(DRUM);
		await settle();
		expect(loads()).toEqual([['Sub', 'new'], ['Kit', 'tracks/3']]);
	});

	it('is never an empty track that is not selected, nor one whose take is waiting for its bar', async () => {
		live.empty = [5];
		defaults.tap(DRUM);
		await settle();
		await vi.advanceTimersByTimeAsync(5000);
		live.empty = [2];
		live.triggered.add('tracks/2/slots/0');
		defaults.tap(BASS);
		await settle();
		expect(loads()).toEqual([['Kit', 'new'], ['Sub', 'new']]);
	});
});

describe('when nothing loads', () => {
	it('a button without a patch, or whose file is gone', () => {
		expect(defaults.tap(KEY)).toBeNull();
		sidebarStore._resetForTests([{ ...newFolderButton('key', { key: 'k', name: 'Key', role: null }), patch: { ...patch('Rhodes'), missing: true } }]);
		expect(defaults.tap(KEY)).toBeNull();
		expect(load).not.toHaveBeenCalled();
	});

	it('its patch is already on the track, whose view it shows', async () => {
		defaults.tap(BASS);
		await settle();
		await catchUp('tracks/3', 'Sub');
		expect(defaults.tap(BASS)).toBeNull();
		expect(loads()).toHaveLength(1);
		expect(instrumentDisplayCoordinator.showInstrumentOn).toHaveBeenCalledWith('tracks/3');
	});

	it('the track holds another patch picked from the folder before the page was opened', async () => {
		recentInstrumentsStore.addInstrument({ ...patch('Moog') }, 'place:bass');
		await catchUp('tracks/3', 'Moog');
		expect(defaults.tap(BASS)).toBeNull();
		expect(load).not.toHaveBeenCalled();
		expect(defaults.tap(DRUM)).not.toBeNull();
	});

	it('the track holds a patch picked through this button, which another on the same folder replaces', async () => {
		buttons({ sub: ['Bass', 'Sub'], growl: ['Bass', 'Growl'] });
		defaults.picked('/lib/Moog.adg', 'sub');
		await catchUp('tracks/3', 'Moog');
		expect(defaults.tap({ id: 'sub', vendorId: 'place:bass' })).toBeNull();
		expect(defaults.tap({ id: 'growl', vendorId: 'place:bass' })).toMatchObject({ name: 'Growl' });
		await settle();
		expect(loads()).toEqual([['Growl', 'tracks/3']]);
	});
});

describe('taps while one loads', () => {
	let land!: (path: string) => void;
	beforeEach(() => {
		load.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)));
	});

	it('load only the last button tapped, on the same track', async () => {
		buttons({ bass: ['Bass', 'Sub'], drum: ['Drum', 'Kit'], key: ['Key', 'Rhodes'] });
		for (const button of [BASS, DRUM, KEY]) defaults.tap(button);
		expect(load).toHaveBeenCalledTimes(1);
		land('tracks/3');
		await settle();
		expect(loads()).toEqual([['Sub', 'new'], ['Rhodes', 'tracks/3']]);
	});

	it('load nothing more once a patch has been picked', async () => {
		defaults.tap(BASS);
		defaults.tap(DRUM);
		defaults.picked('/lib/Moog.adg', 'drum');
		land('tracks/3');
		await settle();
		expect(loads()).toEqual([['Sub', 'new']]);
	});
});

it('says when a load failed, and the next tap tries again', async () => {
	load.mockRejectedValueOnce(new Error('load-failed'));
	defaults.tap(BASS);
	await settle();
	expect(failed).toHaveBeenCalledWith('Sub', expect.any(Error));
	defaults.tap(BASS);
	await settle();
	expect(loads()).toHaveLength(2);
});
