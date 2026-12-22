/**
 * The browser's sidebar and tiles under a finger, in the real browser
 * component: a tap on a folder button loads its patch and opens on it, a take
 * closes the browser (ADR-577), an audio button makes its track (ADR-578), and
 * the + sets the sidebar up beside itself (ADR-579).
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
import { v3ErrorBannerStore } from '$lib/stores/v6/v3ErrorBannerStore.svelte';
import { triggeredSlotsStore } from '$lib/stores/v6/triggeredSlotsStore.svelte';
import type { DefaultPatch, SidebarButton, SidebarChange } from '$lib/types/sidebar';
import { applySidebarChange, newAudioButton, newFolderButton } from '$lib/utils/sidebarButtons';
import { pressTap } from '../../helpers/pressTap';

const place = (id: string, name: string) => ({
	id, key: `place:/lib/${name}`, name, path: `/lib/${name}`, icon: '', role: id, source: `place:${name}`, file: `${id}.json`, totalItems: 2, kinds: { instrument: 2 }
});
const bass = (path: string) => ({
	name: path.split('/').pop()!, path: `${path}.adg`, fullPath: `/lib/Bass/${path}.adg`, type: '.adg', kind: 'instrument' as const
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
const SUB: DefaultPatch = { ...bass('Warm/Sub'), folder: ['Warm'] };

const button = (id: string, name: string) => newFolderButton(id, { key: `place:/lib/${name}`, name, role: name.toLowerCase() });
const DRUM = button('d', 'Drum');
const BASS_BUTTON = { ...button('b', 'Bass'), patch: SUB };
const MIC = { ...newAudioButton('m'), name: 'Mic' };
const LISTING = {
	firstRun: false,
	sources: ['Drum', 'Bass', 'Keys'].map((name) => ({ key: `place:/lib/${name}`, kind: 'place', name, path: `/lib/${name}`, present: true, role: null }))
};

/** The Mac's list, and every change it was sent. */
let mac: { buttons: readonly SidebarButton[]; got: SidebarChange[] };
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
		[...view.container.querySelectorAll<HTMLElement>('[data-sidebar-button]')].find((b) => b.textContent?.trim() === name)!;
	await vi.waitFor(() => expect(button('Bass').classList.contains('unavailable')).toBe(false));
	const tile = (name: string) => [...view.container.querySelectorAll('.preset-tile')].find((t) => t.textContent?.includes(name));
	const sidebar = () => [...view.container.querySelectorAll('[data-sidebar-button]')].map((b) => b.textContent?.trim());
	const page = () => view.container.querySelector<HTMLElement>('[data-sidebar-setup]')?.dataset.sidebarSetup;
	const setUp = () => pressTap(view.getByLabelText('Set up the sidebar'));
	return { ...view, button, tile, sidebar, page, setUp, isOpen: () => !!view.container.querySelector('.pane') };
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
	browserNavigationStore.clearVendorNavigationState();
	replaceTree(1, [track('tracks/1'), track('tracks/2')] as never);
	session.selectTrackOptimistically(2);
	mac = { buttons: [DRUM, BASS_BUTTON, MIC], got: [] };
	prepare.mockReset().mockResolvedValue({ trackPath: 'tracks/3', trackIndex: 3, wasCreated: true });
	vi.stubGlobal('fetch', async (url: unknown, init?: RequestInit) => {
		const path = String(url).split('?')[0];
		if (path.endsWith('index.json')) return Response.json(INDEX);
		if (path.endsWith('bass.json')) return Response.json(BASS);
		if (path.endsWith('/api/sidebar')) {
			if (init?.method === 'PUT') {
				const change = JSON.parse(String(init.body)) as SidebarChange;
				mac.got.push(change);
				mac.buttons = applySidebarChange(mac.buttons, change);
			}
			return Response.json({ buttons: mac.buttons });
		}
		if (path.endsWith('/api/places/list')) return Response.json(LISTING);
		return new Response('', { status: 404 });
	});
});
afterEach(() => {
	cleanup();
	browserModeStore.isLocked = false;
	browserModeStore.isPersistent = false;
	browserModeStore.closeSidebarSetup();
	settingsStore.closeSettings();
	vi.unstubAllGlobals();
});

describe('a tap on a folder button with a patch', () => {
	it('loads the patch and opens the browser on its folder, preparing no other track', async () => {
		const { button, tile, isOpen } = await mount();
		await pressTap(button('Bass'));
		await vi.waitFor(() => expect(tile('Round')).toBeTruthy());
		expect(isOpen()).toBe(true);
		expect(tile('Sub')?.classList.contains('loaded')).toBe(true);
		expect(tile('Moog')).toBeUndefined();
		expect(loads()).toEqual([['midi', '/lib/Bass/Warm/Sub.adg', 'tracks/2']]);
	});

	it('then a pick loads and closes the browser, unless it is locked', async () => {
		const { button, tile, isOpen } = await mount();
		await pressTap(button('Bass'));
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
		await pressTap(button('Bass'));
		await vi.waitFor(() => expect(tile('Round')).toBeTruthy());
		await pressTap(button('Bass'));
		await vi.waitFor(() => expect(tile('Moog')).toBeTruthy());
		expect(loads()).toHaveLength(1);
	});

	it('loads nothing while an instrument is being replaced', async () => {
		const { button } = await mount();
		browserModeStore.openForReplace('tracks/1', '');
		await tick();
		await pressTap(button('Bass'));
		await tick();
		expect(loads()).toEqual([]);
	});
});

it('a tap on a button without a patch only opens it, in the folder it is set to open in', async () => {
	mac.buttons = [{ ...button('b', 'Bass'), folder: ['Hard'] }];
	const { button: named, tile, isOpen } = await mount();
	await pressTap(named('Bass'));
	await vi.waitFor(() => expect(tile('Acid')).toBeTruthy());
	expect(loads()).toEqual([]);
	await pressTap(named('Bass'));
	expect(isOpen()).toBe(false);
});

it('two buttons on one folder each open and load their own', async () => {
	const acid = { ...bass('Hard/Acid'), folder: ['Hard'] };
	mac.buttons = [BASS_BUTTON, { ...button('h', 'Bass'), name: 'Acid line', patch: acid }];
	const { button: named, tile } = await mount();
	await pressTap(named('Bass'));
	await vi.waitFor(() => expect(tile('Round')).toBeTruthy());
	await pressTap(named('Acid line'));
	await vi.waitFor(() => expect(tile('Acid')).toBeTruthy());
	expect(tile('Round')).toBeUndefined();
	await vi.waitFor(() => expect(loads().at(-1)?.[1]).toBe('/lib/Bass/Hard/Acid.adg'));
});

it('a button whose folder is not on the Mac stays, dimmed, and says so when tapped', async () => {
	mac.buttons = [button('b', 'Bass'), button('k', 'Keys')];
	const { button: named, isOpen } = await mount();
	expect(named('Keys').classList.contains('unavailable')).toBe(true);
	await pressTap(named('Keys'));
	expect(isOpen()).toBe(false);
	expect(v3ErrorBannerStore.banner?.code).toBe('sidebar-folder-not-ready');
});

describe('a take on the selected track', () => {
	async function opened() {
		const view = await mount();
		await pressTap(view.button('Bass'));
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

it('holding a tile makes it what the button loads, and holding it again takes it off; neither loads', async () => {
	mac.buttons = [button('b', 'Bass')];
	const { button: named, tile, isOpen } = await mount();
	await pressTap(named('Bass'));
	await vi.waitFor(() => expect(tile('Moog')).toBeTruthy());
	await hold(tile('Moog')!);
	expect(tile('Moog')!.querySelector('.tile-star')).not.toBeNull();
	expect(sidebarStore.patchOf('b')).toMatchObject({ name: 'Moog', folder: [] });
	await hold(tile('Moog')!);
	expect(tile('Moog')!.querySelector('.tile-star')).toBeNull();
	expect(isOpen()).toBe(true);
	expect(loads()).toEqual([]);
});

it('Mic makes an audio track and closes the browser', async () => {
	const { button: named, isOpen } = await mount();
	await pressTap(named('Bass'));
	await vi.waitFor(() => expect(isOpen()).toBe(true));
	await pressTap(named('Mic'));
	expect(loads().at(-1)).toEqual(['audio', '', 'new']);
	expect(isOpen()).toBe(false);
});

describe('setting the sidebar up', () => {
	it('+ opens it beside the sidebar, where a tap on a button shows its page and plays nothing', async () => {
		const { button: named, page, setUp, isOpen, getByLabelText, queryByLabelText } = await mount();
		await setUp();
		expect(page()).toBe('add');
		expect(queryByLabelText('Lock browser open')).toBeNull();
		await pressTap(named('Bass'));
		expect(page()).toBe('folder');
		await pressTap(named('Mic'));
		expect(page()).toBe('audio');
		expect(loads()).toEqual([]);
		await fireEvent.click(getByLabelText('Close browser'));
		expect(isOpen()).toBe(false);
		await pressTap(named('Bass'));
		await vi.waitFor(() => expect(loads()).toHaveLength(1));
	});

	it('adds a folder at the end and opens its page, where it is named and opened in a folder of its own', async () => {
		const { container, sidebar, page, setUp, getByLabelText, getByText } = await mount();
		await setUp();
		await vi.waitFor(() => expect(container.querySelector('[data-source="place:/lib/Bass"]')?.textContent).toContain('In the sidebar. Tap for another'));
		await fireEvent.click(container.querySelector('[data-source="place:/lib/Bass"]')!);
		expect(sidebar()).toEqual(['Drum', 'Bass', 'Mic', 'Bass']);
		expect(page()).toBe('folder');
		await fireEvent.input(getByLabelText('Name'), { target: { value: 'Low' } });
		expect(sidebar().at(-1)).toBe('Low');
		await fireEvent.input(getByLabelText('Name'), { target: { value: ' ' } });
		expect(sidebar().at(-1)).toBe('Low');
		await vi.waitFor(() => expect(getByText('Hard')).toBeTruthy());
		await fireEvent.click(getByText('Hard'));
		await fireEvent.click(getByLabelText('violet'));
		await vi.waitFor(() => expect(mac.buttons.at(-1)).toMatchObject({ name: 'Low', folder: ['Hard'], color: 'violet', patch: null }));
	});

	it('an audio button takes an effect', async () => {
		const { container, page, setUp, getByText, getByLabelText } = await mount();
		await setUp();
		await fireEvent.click(getByText('An input, and an effect if you want one'));
		expect(page()).toBe('audio');
		expect((getByLabelText('Name') as HTMLInputElement).value).toBe('Audio');
		const chip = [...container.querySelectorAll('[aria-label="Effect"] .chip')].find((c) => c.textContent === 'Reverb')!;
		await fireEvent.click(chip);
		expect(chip.getAttribute('aria-pressed')).toBe('true');
		await vi.waitFor(() => expect(mac.buttons.at(-1)).toMatchObject({ kind: 'audio', effect: 'reverb', input: '' }));
	});

	it('removes a button, and Undo puts it back where it was', async () => {
		const { button: named, sidebar, page, setUp, getByText, getByRole, queryByText } = await mount();
		await setUp();
		await pressTap(named('Bass'));
		await fireEvent.click(getByText('Remove button'));
		expect(sidebar()).toEqual(['Drum', 'Mic']);
		expect(page()).toBe('add');
		expect(getByRole('status').textContent).toContain('Bass removed. Its folder in Live is untouched.');
		await fireEvent.click(getByText('Undo'));
		expect(sidebar()).toEqual(['Drum', 'Bass', 'Mic']);
		expect(queryByText('Undo')).toBeNull();
		await vi.waitFor(() => expect(mac.buttons).toEqual([DRUM, BASS_BUTTON, MIC]));
	});

	it('the arrow keys move a focused button, which keeps the focus', async () => {
		const { button: named, sidebar, setUp } = await mount();
		await setUp();
		named('Mic').focus();
		await fireEvent.keyDown(named('Mic'), { key: 'ArrowUp' });
		await vi.waitFor(() => expect(document.activeElement).toBe(named('Mic')));
		expect(sidebar()).toEqual(['Drum', 'Mic', 'Bass']);
		await fireEvent.keyDown(named('Drum'), { key: 'ArrowUp' });
		expect(sidebar()).toEqual(['Drum', 'Mic', 'Bass']);
	});

	it('Choose another… lists the folder’s patches, and the one tapped is what the button loads', async () => {
		const { button: named, tile, page, setUp, getByText, getByLabelText, container } = await mount();
		await setUp();
		await pressTap(named('Bass'));
		await fireEvent.click(getByText('Choose another…'));
		await vi.waitFor(() => expect(tile('Round')).toBeTruthy());
		expect(container.textContent).toContain('Pick a patch');
		await fireEvent.click(getByLabelText('Back to the button'));
		expect(page()).toBe('folder');
		await fireEvent.click(getByText('Choose another…'));
		await vi.waitFor(() => expect(tile('Round')).toBeTruthy());
		await pressTap(tile('Round')!);
		expect(page()).toBe('folder');
		expect(sidebarStore.patchOf('b')).toMatchObject({ name: 'Round', folder: ['Warm'] });
		expect(loads()).toEqual([]);
	});

	it('from Settings’ checklist, the X goes back to it', async () => {
		const { page, isOpen, getByLabelText } = await mount();
		browserModeStore.openSidebarSetup(null, { fromSettings: true });
		await vi.waitFor(() => expect(page()).toBe('add'));
		await fireEvent.click(getByLabelText('Close browser'));
		expect(isOpen()).toBe(false);
		expect(settingsStore.open).toBe(true);
		expect(settingsStore.section).toBe('setup');
	});
});
