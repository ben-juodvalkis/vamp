/** A Place's default patch, loaded by the tap that opens it (ADR-577): when, and onto which track. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const live = vi.hoisted(() => ({
	selected: 'tracks/2',
	empty: [] as number[],
	triggered: new Set<string>(),
	tracks: new Map<string, { preset?: string; slots: Map<string, unknown> }>()
}));
vi.mock('$lib/components/v6/browser/utils/presetLoader', () => ({ loadPresetWithVariant: vi.fn() }));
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
import { recentInstrumentsStore } from '$lib/stores/v6/recentInstrumentsStore.svelte';
import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';
import type { DefaultPatch } from '$lib/types/sidebar';

const patch = (name: string): DefaultPatch => ({ name, path: name, fullPath: `/lib/${name}.adg`, type: '.adg', folder: ['Warm'] });
const load = vi.mocked(loadPresetWithVariant);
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
	sidebarStore._resetForTests({ defaults: { 'place:bass': patch('Sub'), 'place:drum': patch('Kit') } });
	defaults = new PlaceDefault(failed);
});
afterEach(() => vi.useRealTimers());

describe('where a default lands', () => {
	it('is a new track when the selected one holds a clip', async () => {
		expect(defaults.tap('place:bass')).toMatchObject({ name: 'Sub', folder: ['Warm'] });
		await settle();
		expect(loads()).toEqual([['Sub', 'new']]);
	});

	it('is the selected track while that has no clip: another Place replaces the sound just loaded', async () => {
		defaults.tap('place:bass');
		await settle();
		await catchUp('tracks/3', 'Sub');
		defaults.tap('place:drum');
		await settle();
		expect(loads()).toEqual([['Sub', 'new'], ['Kit', 'tracks/3']]);
	});

	it('is the track it just made, before the store has it', async () => {
		defaults.tap('place:bass');
		await settle();
		defaults.tap('place:drum');
		await settle();
		expect(loads()).toEqual([['Sub', 'new'], ['Kit', 'tracks/3']]);
	});

	it('is never an empty track that is not selected, nor one whose take is waiting for its bar', async () => {
		live.empty = [5];
		defaults.tap('place:drum');
		await settle();
		await vi.advanceTimersByTimeAsync(5000);
		live.empty = [2];
		live.triggered.add('tracks/2/slots/0');
		defaults.tap('place:bass');
		await settle();
		expect(loads()).toEqual([['Kit', 'new'], ['Sub', 'new']]);
	});
});

describe('when nothing loads', () => {
	it('a Place without a default', () => {
		expect(defaults.tap('place:key')).toBeNull();
		expect(load).not.toHaveBeenCalled();
	});

	it('the default is already on the track', async () => {
		defaults.tap('place:bass');
		await settle();
		await catchUp('tracks/3', 'Sub');
		expect(defaults.tap('place:bass')).toBeNull();
		expect(loads()).toHaveLength(1);
	});

	it('the track holds another patch picked from the Place', async () => {
		recentInstrumentsStore.addInstrument({ ...patch('Moog') }, 'place:bass');
		await catchUp('tracks/3', 'Moog');
		expect(defaults.tap('place:bass')).toBeNull();
		expect(load).not.toHaveBeenCalled();
		expect(defaults.tap('place:drum')).not.toBeNull();
	});
});

describe('taps while one loads', () => {
	let land!: (path: string) => void;
	beforeEach(() => {
		load.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)));
	});

	it('load only the last Place tapped, on the same track', async () => {
		sidebarStore._resetForTests({ defaults: { 'place:bass': patch('Sub'), 'place:drum': patch('Kit'), 'place:key': patch('Rhodes') } });
		for (const place of ['place:bass', 'place:drum', 'place:key']) defaults.tap(place);
		expect(load).toHaveBeenCalledTimes(1);
		land('tracks/3');
		await settle();
		expect(loads()).toEqual([['Sub', 'new'], ['Rhodes', 'tracks/3']]);
	});

	it('load nothing more once a patch has been picked', async () => {
		defaults.tap('place:bass');
		defaults.tap('place:drum');
		defaults.dropQueued();
		land('tracks/3');
		await settle();
		expect(loads()).toEqual([['Sub', 'new']]);
	});
});

it('says when a load failed, and the next tap tries again', async () => {
	load.mockRejectedValueOnce(new Error('load-failed'));
	defaults.tap('place:bass');
	await settle();
	expect(failed).toHaveBeenCalledWith('Sub', expect.any(Error));
	defaults.tap('place:bass');
	await settle();
	expect(loads()).toHaveLength(2);
});
