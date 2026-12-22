/**
 * The browser's rail and tiles under a finger (ADR-577), in the real browser
 * component: with a sound to load, a tap on a Place's button loads it and a
 * hold opens the browser; with none, or the browser open, a press opens.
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
import { browserModeStore } from '$lib/stores/v6/browserModeStore.svelte';
import { quickSoundsStore } from '$lib/stores/v6/quickSoundsStore.svelte';
import { recentInstrumentsStore } from '$lib/stores/v6/recentInstrumentsStore.svelte';
import { pressTap } from '../../helpers/pressTap';

const place = (id: string, name: string) => ({
	id, name, path: `/lib/${name}`, icon: '', role: id, source: `place:${name}`, file: `${id}.json`, totalItems: 2, kinds: { instrument: 2 }
});
const bass = (name: string) => ({ name, path: `Bass/${name}.adg`, fullPath: `/lib/Bass/${name}.adg`, type: '.adg', kind: 'instrument' });
const INDEX = { metadata: { version: 1 }, places: [place('drum', 'Drum'), place('bass', 'Bass')], aliases: {} };
const BASS = {
	metadata: { placeId: 'bass', name: 'Bass', path: '/lib/Bass', role: 'bass' },
	tree: { folders: {}, presets: [bass('Moog'), bass('Sub')], kinds: { instrument: 2 } }
};

let starred: Record<string, unknown[]>;
const prepare = vi.mocked(prepareForPreset);

async function mount() {
	const view = render(DrillDownBrowser);
	const button = (name: string) => view.container.querySelectorAll('.places-rail .category-button')[name === 'Drum' ? 1 : 2]!;
	await vi.waitFor(() => expect(button('Bass')?.textContent).toContain('Bass'));
	return { ...view, button, isOpen: () => !!view.container.querySelector('.pane') };
}
const down = (node: Element) => fireEvent.pointerDown(node, { pointerId: 1, pointerType: 'touch' });
const up = (node: Element) => fireEvent.pointerUp(node, { pointerId: 1, pointerType: 'touch' });
async function hold(node: Element) {
	await down(node);
	await new Promise((resolve) => setTimeout(resolve, HOLD_MS + 60));
	await up(node);
	await tick();
}

beforeEach(() => {
	clearPlacesIndexCache();
	recentInstrumentsStore.clear();
	quickSoundsStore._resetForTests();
	starred = { 'place:bass': [bass('Sub')] };
	prepare.mockReset().mockResolvedValue({ trackPath: 'tracks/3', trackIndex: 3, wasCreated: true });
	vi.stubGlobal('fetch', async (url: unknown, init?: RequestInit) => {
		const path = String(url).split('?')[0];
		if (path.endsWith('index.json')) return Response.json(INDEX);
		if (path.endsWith('bass.json')) return Response.json(BASS);
		if (path.endsWith('/api/quick-sounds')) {
			if (init?.method === 'PUT') {
				const { place: id, sound, starred: on } = JSON.parse(String(init.body));
				starred = { ...starred, [id]: on ? [...(starred[id] ?? []), sound] : [] };
			}
			return Response.json({ places: starred });
		}
		return new Response('', { status: 404 });
	});
});
afterEach(() => {
	cleanup();
	browserModeStore.isPersistent = false;
	vi.unstubAllGlobals();
});

describe('a Place button with a sound to load', () => {
	it('loads it on a tap, wears its name, and leaves the browser shut', async () => {
		const { button, isOpen } = await mount();
		await pressTap(button('Bass'));
		await vi.waitFor(() => expect(prepare).toHaveBeenCalledTimes(1));
		expect(prepare.mock.calls[0].slice(0, 3)).toEqual(['midi', '/lib/Bass/Sub.adg', 'new']);
		expect(button('Bass').textContent).toContain('Sub');
		expect(isOpen()).toBe(false);
	});

	it('opens the browser on a hold and loads nothing', async () => {
		const { button, isOpen } = await mount();
		await down(button('Bass'));
		expect(button('Bass').querySelector('.hold-fill')).not.toBeNull();
		await up(button('Bass'));
		prepare.mockClear();
		await hold(button('Bass'));
		expect(isOpen()).toBe(true);
		expect(button('Bass').querySelector('.hold-fill')).toBeNull();
		expect(prepare).not.toHaveBeenCalledWith('midi', '/lib/Bass/Sub.adg', expect.anything());
	});
});

describe('a Place button that opens', () => {
	it('opens at finger-down on a Place with no sound yet', async () => {
		const { button, isOpen } = await mount();
		await down(button('Drum'));
		await tick();
		expect(isOpen()).toBe(true);
	});

	it('switches Place at finger-down while the browser is open', async () => {
		const { button } = await mount();
		await pressTap(button('Drum'));
		await down(button('Bass'));
		await tick();
		expect(button('Bass').classList.contains('selected')).toBe(true);
		expect(prepare).not.toHaveBeenCalledWith('midi', '/lib/Bass/Sub.adg', expect.anything(), expect.anything(), expect.anything());
	});
});

describe('a preset tile', () => {
	it('takes a star on a hold and still loads on a tap', async () => {
		starred = {};
		const { button, container, isOpen } = await mount();
		await pressTap(button('Bass'));
		const tile = () => [...container.querySelectorAll('.preset-tile')].find((t) => t.textContent?.includes('Moog'))!;
		await vi.waitFor(() => expect(tile()).toBeTruthy());
		await hold(tile());
		expect(tile().querySelector('.tile-star')).not.toBeNull();
		expect(quickSoundsStore.sounds('place:bass').map((s) => s.name)).toEqual(['Moog']);
		expect(isOpen()).toBe(true);
		await hold(tile());
		expect(tile().querySelector('.tile-star')).toBeNull();
		await pressTap(tile());
		await vi.waitFor(() => expect(prepare.mock.calls.some((c) => c[1] === '/lib/Bass/Moog.adg')).toBe(true));
		expect(isOpen()).toBe(false);
	});
});
