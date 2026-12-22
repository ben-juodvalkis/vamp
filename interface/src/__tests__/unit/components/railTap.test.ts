/**
 * The browser's rail and tiles under a finger, in the real browser component:
 * a tap on a Place loads its default and opens on it, a take closes the
 * browser, and a default is picked by a hold or from Settings (ADR-577);
 * Guitar, Bass and Mic make audio tracks (ADR-578).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/services/trackPreparation', () => ({ prepareForPreset: vi.fn(), NEW_TRACK_TARGET: 'new' }));
vi.mock('$lib/utils/logger', () => ({
	logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

import { cleanup, fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import DrillDownBrowser from '$lib/components/v6/browser/DrillDownBrowser.v6.svelte';
import { HOLD_MS } from '$lib/actions/pressMachine';
import { prepareForPreset } from '$lib/services/trackPreparation';
import { clearPlacesIndexCache } from '$lib/services/adapters/placesAdapter';
import { session } from '$lib/stores/session.svelte';
import { replaceTree } from '$lib/stores/v3/normalized.svelte';
import { browserModeStore } from '$lib/stores/v6/browserModeStore.svelte';
import { browserNavigationStore } from '$lib/stores/v6/browserNavigationStore.svelte';
import { recentInstrumentsStore } from '$lib/stores/v6/recentInstrumentsStore.svelte';
import { settingsStore } from '$lib/stores/v6/settingsStore.svelte';
import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';
import { triggeredSlotsStore } from '$lib/stores/v6/triggeredSlotsStore.svelte';
import { pressTap } from '../../helpers/pressTap';

const place = (id: string, name: string) => ({
	id, name, path: `/lib/${name}`, icon: '', role: id, source: `place:${name}`, file: `${id}.json`, totalItems: 2, kinds: { instrument: 2 }
});
const bass = (path: string) => ({
	name: path.split('/').pop()!, path: `${path}.adg`, fullPath: `/lib/Bass/${path}.adg`, type: '.adg', kind: 'instrument'
});
const INDEX = { metadata: { version: 1 }, places: [place('drum', 'Drum'), place('bass', 'Bass')], aliases: {} };
const BASS = {
	metadata: { placeId: 'bass', name: 'Bass', path: '/lib/Bass', role: 'bass' },
	tree: {
		folders: {
			Warm: { folders: {}, presets: [bass('Warm/Sub'), bass('Warm/Round')], kinds: { instrument: 2 } },
			Hard: { folders: {}, presets: [bass('Hard/Acid')], kinds: { instrument: 1 } }
		},
		presets: [bass('Moog')],
		kinds: { instrument: 4 }
	}
};
const SUB = { ...bass('Warm/Sub'), folder: ['Warm'] };

let saved: { defaults: Record<string, unknown>; inputs: object };
const prepare = vi.mocked(prepareForPreset);
/** Every load asked of Live, a track prepared with nothing on it included. */
const loads = () => prepare.mock.calls.map((c) => c.slice(0, 3));

function track(path: string, more: object = {}) {
	return {
		trackPath: path, name: path, color: 0, mute: false, solo: false, arm: true, hasMidiInput: true, hasAudioInput: false,
		hasArrangementClips: false, isFoldable: false, foldState: false, groupTrackIndex: -1, role: '', panning: 0, volume: 0.5,
		devices: new Map(), slots: new Map([[`${path}/slots/0`, { slotPath: `${path}/slots/0`, state: 'empty' }]]), ...more
	};
}

async function mount() {
	const view = render(DrillDownBrowser);
	const button = (name: string) =>
		[...view.container.querySelectorAll('.places-rail .category-button:not([data-audio-button])')].find((b) => b.textContent?.trim() === name)!;
	await vi.waitFor(() => expect(button('Bass')).toBeTruthy());
	await vi.waitFor(() => expect(sidebarStore.defaultOf('place:bass')?.name).toBe((saved.defaults['place:bass'] as typeof SUB)?.name));
	const tile = (name: string) => [...view.container.querySelectorAll('.preset-tile')].find((t) => t.textContent?.includes(name));
	return { ...view, button, tile, isOpen: () => !!view.container.querySelector('.pane') };
}
async function hold(node: Element) {
	await fireEvent.pointerDown(node, { pointerId: 1, pointerType: 'touch' });
	await new Promise((resolve) => setTimeout(resolve, HOLD_MS + 60));
	await fireEvent.pointerUp(node, { pointerId: 1, pointerType: 'touch' });
	await tick();
}

beforeEach(() => {
	clearPlacesIndexCache();
	recentInstrumentsStore.clear();
	sidebarStore._resetForTests();
	triggeredSlotsStore.clear();
	browserModeStore.setBrowseMode('midi');
	browserNavigationStore.rememberPath('place:bass', []);
	replaceTree(1, [track('tracks/1'), track('tracks/2')] as never);
	session.selectTrackOptimistically(2);
	saved = { defaults: { 'place:bass': SUB }, inputs: {} };
	prepare.mockReset().mockResolvedValue({ trackPath: 'tracks/3', trackIndex: 3, wasCreated: true });
	vi.stubGlobal('fetch', async (url: unknown, init?: RequestInit) => {
		const path = String(url).split('?')[0];
		if (path.endsWith('index.json')) return Response.json(INDEX);
		if (path.endsWith('bass.json')) return Response.json(BASS);
		if (path.endsWith('/api/sidebar')) {
			if (init?.method === 'PUT') {
				const { place: id, patch } = JSON.parse(String(init.body));
				saved = { ...saved, defaults: patch ? { [id]: patch } : {} };
			}
			return Response.json(saved);
		}
		return new Response('', { status: 404 });
	});
});
afterEach(() => {
	cleanup();
	browserModeStore.isLocked = false;
	browserModeStore.isPersistent = false;
	browserModeStore.pickingDefault = false;
	settingsStore.closeSettings();
	vi.unstubAllGlobals();
});

describe('a tap on a Place with a default', () => {
	it('loads the default and opens the browser on its folder, preparing no other track', async () => {
		const { button, tile, isOpen } = await mount();
		await fireEvent.pointerDown(button('Bass'));
		await vi.waitFor(() => expect(tile('Round')).toBeTruthy());
		expect(isOpen()).toBe(true);
		expect(tile('Sub')?.classList.contains('loaded')).toBe(true);
		expect(tile('Moog')).toBeUndefined();
		expect(loads()).toEqual([['midi', '/lib/Bass/Warm/Sub.adg', 'tracks/2']]);
	});

	it('then a pick loads and closes the browser, unless it is locked', async () => {
		const { button, tile, isOpen } = await mount();
		await fireEvent.pointerDown(button('Bass'));
		await vi.waitFor(() => expect(tile('Round')).toBeTruthy());
		browserModeStore.isLocked = true;
		await pressTap(tile('Round')!);
		await vi.waitFor(() => expect(loads().at(-1)?.[1]).toBe('/lib/Bass/Warm/Round.adg'));
		expect(isOpen()).toBe(true);
		browserModeStore.isLocked = false;
		await pressTap(tile('Sub')!);
		expect(isOpen()).toBe(false);
	});

	it('goes to the top on a second tap, loading nothing again', async () => {
		const { button, tile } = await mount();
		await fireEvent.pointerDown(button('Bass'));
		await vi.waitFor(() => expect(tile('Round')).toBeTruthy());
		await fireEvent.pointerDown(button('Bass'));
		await vi.waitFor(() => expect(tile('Moog')).toBeTruthy());
		expect(loads()).toHaveLength(1);
	});

	it('loads nothing while an instrument is being replaced', async () => {
		const { button } = await mount();
		browserModeStore.openForReplace('tracks/1', '');
		await tick();
		await fireEvent.pointerDown(button('Bass'));
		await tick();
		expect(loads()).toEqual([]);
	});
});

it('a tap on a Place without a default only opens it', async () => {
	saved = { defaults: {}, inputs: {} };
	const { button, isOpen } = await mount();
	await fireEvent.pointerDown(button('Bass'));
	expect(isOpen()).toBe(true);
	expect(loads()).toEqual([]);
});

describe('a take on the selected track', () => {
	async function opened() {
		const view = await mount();
		await fireEvent.pointerDown(view.button('Bass'));
		await vi.waitFor(() => expect(view.isOpen()).toBe(true));
		return view;
	}

	it('closes the browser as soon as it is queued', async () => {
		const { isOpen } = await opened();
		triggeredSlotsStore.set('tracks/2/slots/0', true);
		await tick();
		expect(isOpen()).toBe(false);
	});

	it('leaves a locked browser open', async () => {
		const { isOpen } = await opened();
		browserModeStore.isLocked = true;
		triggeredSlotsStore.set('tracks/2/slots/0', true);
		await tick();
		expect(isOpen()).toBe(true);
	});

	it('does not close it from another track, nor when that track is selected afterwards', async () => {
		const { isOpen } = await opened();
		triggeredSlotsStore.set('tracks/1/slots/0', true);
		await tick();
		session.selectTrackOptimistically(1);
		await tick();
		expect(isOpen()).toBe(true);
	});
});

describe('choosing a default', () => {
	it('by holding a tile, and holding it again takes it off; neither loads', async () => {
		saved = { defaults: {}, inputs: {} };
		const { button, tile, isOpen } = await mount();
		await fireEvent.pointerDown(button('Bass'));
		await vi.waitFor(() => expect(tile('Moog')).toBeTruthy());
		await hold(tile('Moog')!);
		expect(tile('Moog')!.querySelector('.tile-star')).not.toBeNull();
		expect(sidebarStore.defaultOf('place:bass')).toMatchObject({ name: 'Moog', folder: [] });
		await hold(tile('Moog')!);
		expect(tile('Moog')!.querySelector('.tile-star')).toBeNull();
		expect(isOpen()).toBe(true);
		expect(loads()).toEqual([]);
	});

	it('from Settings: the next tile tapped is it, nothing loads, and Settings comes back', async () => {
		const { tile, isOpen, container } = await mount();
		browserModeStore.openToPickDefault('place:bass');
		await vi.waitFor(() => expect(tile('Round')).toBeTruthy());
		expect(container.textContent).toContain('Pick default');
		await pressTap(tile('Round')!);
		await vi.waitFor(() => expect(settingsStore.open).toBe(true));
		expect(settingsStore.section).toBe('places');
		expect(sidebarStore.defaultOf('place:bass')).toMatchObject({ name: 'Round', folder: ['Warm'] });
		expect(isOpen()).toBe(false);
		expect(browserModeStore.pickingDefault).toBe(false);
		expect(loads()).toEqual([]);
	});
});

it('Mic makes an audio track and closes the browser', async () => {
	const { button, container, isOpen } = await mount();
	await fireEvent.pointerDown(button('Bass'));
	await vi.waitFor(() => expect(isOpen()).toBe(true));
	await pressTap(container.querySelector('[data-audio-button="mic"]')!);
	expect(loads().at(-1)).toEqual(['audio', '', 'new']);
	expect(isOpen()).toBe(false);
});
