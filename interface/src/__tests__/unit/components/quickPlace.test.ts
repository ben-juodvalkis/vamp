/** A tap on a Place's rail button (ADR-577): which sound, onto which track. */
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

import { QuickPlace } from '$lib/components/v6/browser/quickPlace.svelte';
import { loadPresetWithVariant } from '$lib/components/v6/browser/utils/presetLoader';
import { soundAfter } from '$lib/components/v6/browser/utils/quickPlaceModel';
import { quickSoundsStore } from '$lib/stores/v6/quickSoundsStore.svelte';
import type { QuickSound } from '$lib/types/quickSounds';

const sound = (name: string): QuickSound => ({ name, path: name, fullPath: `/lib/${name}.adg`, type: '.adg' });
const load = vi.mocked(loadPresetWithVariant);
/** What each load asked for: the sound and its target. */
const loads = () => load.mock.calls.map(([preset, , , target]) => [preset.name, target]);
const settle = () => vi.advanceTimersByTimeAsync(0);

const REVEAL_MS = 750;
const open = vi.fn();
const failed = vi.fn();
let quick: QuickPlace;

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
	load.mockReset().mockImplementation(async (_p, _v, _i, target) => (target === 'new' ? 'tracks/3' : target));
	open.mockReset();
	failed.mockReset();
	quickSoundsStore._resetForTests({
		'place:bass': [sound('Sub'), sound('Upright'), sound('Moog')],
		'place:drum': [sound('Kit')]
	});
	quick = new QuickPlace({ open, failed, revealMs: REVEAL_MS });
});
afterEach(() => {
	quick.destroy();
	vi.useRealTimers();
});

describe('soundAfter', () => {
	const list = [sound('A'), sound('B'), sound('C')];
	const names = (held: string | null, steps?: number) => soundAfter(list, held, steps)?.name ?? null;
	it('starts at the top and goes round', () => {
		expect(names(null)).toBe('A');
		expect(names('/lib/Other.adg')).toBe('A');
		expect(names('/lib/A.adg')).toBe('B');
		expect(names('/lib/C.adg')).toBe('A');
		expect(names('/lib/A.adg', 2)).toBe('C');
		expect(names(null, 2)).toBe('B');
	});
	it('has nothing when it would come back to the sound already there', () => {
		expect(names('/lib/A.adg', 3)).toBeNull();
		expect(soundAfter([list[0]], '/lib/A.adg')).toBeNull();
		expect(soundAfter([], null)).toBeNull();
	});
});

describe('where a tap lands', () => {
	it('makes a new track when the selected one holds a clip', async () => {
		quick.tap('place:bass');
		await settle();
		expect(loads()).toEqual([['Sub', 'new']]);
	});

	it('steps on through the list on that track until it holds a clip, then starts a new one at the top', async () => {
		quick.tap('place:bass');
		await settle();
		await catchUp('tracks/3', 'Sub');
		quick.tap('place:bass');
		await settle();
		await catchUp('tracks/3', 'Upright');
		live.empty = [];
		quick.tap('place:bass');
		await settle();
		expect(loads()).toEqual([
			['Sub', 'new'],
			['Upright', 'tracks/3'],
			['Sub', 'new']
		]);
	});

	it('leaves an empty track that is not the selected one alone', async () => {
		live.empty = [5];
		quick.tap('place:drum');
		await settle();
		expect(loads()).toEqual([['Kit', 'new']]);
	});

	it('leaves a track whose first take is waiting for its bar alone', async () => {
		live.empty = [2];
		live.triggered.add('tracks/2/slots/0');
		quick.tap('place:drum');
		await settle();
		expect(loads()).toEqual([['Kit', 'new']]);
	});

	it('uses the track it just made before the store has it', async () => {
		quick.tap('place:bass');
		await settle();
		quick.tap('place:bass');
		await settle();
		expect(loads()).toEqual([
			['Sub', 'new'],
			['Upright', 'tracks/3']
		]);
	});
});

describe('taps while a sound loads', () => {
	it('loads only where the taps ended up', async () => {
		let land!: (path: string) => void;
		load.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)));
		quick.tap('place:bass');
		quick.tap('place:bass');
		quick.tap('place:bass');
		expect(load).toHaveBeenCalledTimes(1);
		land('tracks/3');
		await settle();
		expect(loads()).toEqual([
			['Sub', 'new'],
			['Moog', 'tracks/3']
		]);
	});

	it('a double tap on a Place with one sound loads it once and opens nothing', async () => {
		quick.tap('place:drum');
		quick.tap('place:drum');
		await settle();
		quick.tap('place:drum');
		await settle();
		expect(loads()).toEqual([['Kit', 'new']]);
		expect(open).not.toHaveBeenCalled();
	});
});

describe('when there is nothing to load', () => {
	it('opens the browser on a Place with no sound yet', () => {
		quick.tap('place:key');
		expect(open).toHaveBeenCalledWith('place:key');
	});

	it('opens it when the only sound is already on the track', async () => {
		quick.tap('place:drum');
		await settle();
		await catchUp('tracks/3', 'Kit');
		quick.tap('place:drum');
		expect(open).toHaveBeenCalledWith('place:drum');
	});
});

describe('the button', () => {
	it('wears the sound from the tap until it has been read', async () => {
		quick.tap('place:bass');
		expect(quick.showing).toEqual({ place: 'place:bass', name: 'Sub' });
		await vi.advanceTimersByTimeAsync(REVEAL_MS - 1);
		expect(quick.showing).not.toBeNull();
		await vi.advanceTimersByTimeAsync(1);
		expect(quick.showing).toBeNull();
	});

	it('says a load failed, and the next tap goes past that sound', async () => {
		load.mockRejectedValueOnce(new Error('load-failed'));
		quick.tap('place:bass');
		await settle();
		expect(failed).toHaveBeenCalledWith('Sub', expect.any(Error));
		expect(quick.showing).toBeNull();
		quick.tap('place:bass');
		await settle();
		expect(loads().map(([name]) => name)).toEqual(['Sub', 'Upright']);
	});
});
