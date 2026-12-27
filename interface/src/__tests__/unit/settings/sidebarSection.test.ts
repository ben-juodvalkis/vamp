/**
 * Settings → Sidebar over the real browser (ADR-580): buttons are added,
 * changed, moved and removed there, and a button's patch is picked in the
 * browser, which gives the screen back.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/services/trackPreparation', () => ({ prepareForPreset: vi.fn(), NEW_TRACK_TARGET: 'new' }));
vi.mock('$lib/utils/logger', () => ({
	logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

import { cleanup, fireEvent, render } from '@testing-library/svelte';
import { prepareForPreset } from '$lib/services/trackPreparation';
import { clearPlacesIndexCache } from '$lib/services/adapters/placesAdapter';
import { browserModeStore } from '$lib/stores/v6/browserModeStore.svelte';
import { browserNavigationStore } from '$lib/stores/v6/browserNavigationStore.svelte';
import { settingsStore } from '$lib/stores/v6/settingsStore.svelte';
import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';
import type { SidebarButton, SidebarChange } from '$lib/types/sidebar';
import { applySidebarChange, newAudioButton, newFolderButton } from '$lib/utils/sidebarButtons';
import { pressTap } from '../../helpers/pressTap';
import SettingsOverBrowser from './SettingsOverBrowser.svelte';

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
const button = (id: string, name: string) => newFolderButton(id, { key: `place:/lib/${name}`, name, role: name.toLowerCase() });
const DRUM = button('d', 'Drum');
const BASS_BUTTON = { ...button('b', 'Bass'), patch: { ...bass('Warm/Sub'), folder: ['Warm'] } };
const MIC = { ...newAudioButton('m'), name: 'Mic' };
const LISTING = {
	firstRun: false,
	sources: ['Drum', 'Bass', 'Keys'].map((name) => ({ key: `place:/lib/${name}`, kind: 'place', name, path: `/lib/${name}`, present: true, role: null }))
};

let mac: readonly SidebarButton[];

async function mount() {
	settingsStore.openSettings('sidebar');
	const view = render(SettingsOverBrowser);
	const names = (root: string) => [...view.container.querySelectorAll(`${root} [data-sidebar-button]`)].map((b) => b.textContent?.trim());
	const row = (name: string) =>
		[...view.container.querySelectorAll<HTMLElement>('.rows [data-sidebar-button]')].find((b) => b.textContent?.trim() === name)!;
	const rail = () => names('.places-rail');
	const rows = () => names('.rows');
	const page = () => view.container.querySelector<HTMLElement>('[data-sidebar-setup]')?.dataset.sidebarSetup;
	const tile = (name: string) => [...view.container.querySelectorAll('.preset-tile')].find((t) => t.textContent?.includes(name));
	const add = () => fireEvent.click(view.getByRole('button', { name: 'Add button' }));
	await vi.waitFor(() => expect(row('Bass')).toBeTruthy());
	return { ...view, row, rail, rows, page, tile, add, isOpen: () => !!view.container.querySelector('.pane') };
}

beforeEach(() => {
	clearPlacesIndexCache();
	sidebarStore._resetForTests();
	browserModeStore.setBrowseMode('midi');
	browserNavigationStore.clearVendorNavigationState();
	mac = [DRUM, BASS_BUTTON, MIC];
	vi.mocked(prepareForPreset).mockReset();
	vi.stubGlobal('fetch', async (url: unknown, init?: RequestInit) => {
		const path = String(url).split('?')[0];
		if (path.endsWith('index.json')) return Response.json(INDEX);
		if (path.endsWith('bass.json')) return Response.json(BASS);
		if (path.endsWith('/api/sidebar')) {
			if (init?.method === 'PUT') mac = applySidebarChange(mac, JSON.parse(String(init.body)) as SidebarChange);
			return Response.json({ buttons: mac });
		}
		if (path.endsWith('/api/places/list')) return Response.json(LISTING);
		return new Response('', { status: 404 });
	});
});
afterEach(() => {
	cleanup();
	browserModeStore.isPersistent = false;
	browserModeStore.endPick();
	settingsStore.closeSettings();
	settingsStore.section = 'recording';
	vi.unstubAllGlobals();
});

it('a tap on a row shows its page, and the playing sidebar has no + of its own', async () => {
	const { container, row, page, isOpen } = await mount();
	expect(page()).toBeUndefined();
	await pressTap(row('Bass'));
	expect(page()).toBe('folder');
	await pressTap(row('Mic'));
	expect(page()).toBe('audio');
	expect(isOpen()).toBe(false);
	expect(container.querySelector('.places-rail .add')).toBeNull();
});

it('adds a folder at the end and opens its page, where it is named and opened in a folder of its own', async () => {
	const { container, rail, rows, page, add, getByLabelText, getByRole } = await mount();
	await add();
	expect(page()).toBe('add');
	await vi.waitFor(() => expect(container.querySelector('[data-source="place:/lib/Bass"]')?.textContent).toContain('In the sidebar. Tap for another'));
	await fireEvent.click(container.querySelector('[data-source="place:/lib/Bass"]')!);
	expect(rows()).toEqual(['Drum', 'Bass', 'Mic', 'Bass']);
	expect(page()).toBe('folder');
	await fireEvent.input(getByLabelText('Name'), { target: { value: 'Low' } });
	await fireEvent.input(getByLabelText('Name'), { target: { value: ' ' } });
	expect(rail()).toEqual(['Drum', 'Bass', 'Mic', 'Low']);
	await vi.waitFor(() => expect(getByRole('button', { name: 'Hard' })).toBeTruthy());
	await fireEvent.click(getByRole('button', { name: 'Hard' }));
	await fireEvent.click(getByLabelText('violet'));
	await vi.waitFor(() => expect(mac.at(-1)).toMatchObject({ name: 'Low', folder: ['Hard'], color: 'violet', patch: null }));
});

it('an audio button takes an effect', async () => {
	const { container, page, add, getByText, getByLabelText } = await mount();
	await add();
	await fireEvent.click(getByText('An input, and an effect if you want one'));
	expect(page()).toBe('audio');
	expect((getByLabelText('Name') as HTMLInputElement).value).toBe('Audio');
	const chip = [...container.querySelectorAll('[aria-label="Effect"] .chip')].find((c) => c.textContent === 'Reverb')!;
	await fireEvent.click(chip);
	expect(chip.getAttribute('aria-pressed')).toBe('true');
	await vi.waitFor(() => expect(mac.at(-1)).toMatchObject({ kind: 'audio', effect: 'reverb', input: '' }));
});

it('an audio button slides out tracks, each with a name and an effect of its own (ADR-586)', async () => {
	const { container, row, getByText, getAllByLabelText } = await mount();
	await pressTap(row('Mic'));
	await fireEvent.click(getByText('Add a track'));
	await fireEvent.input(getAllByLabelText('Name')[1], { target: { value: 'Bass DI' } });
	await fireEvent.click([...container.querySelectorAll('.choice [aria-label="Effect"] .chip')].find((c) => c.textContent === 'Reverb')!);
	await vi.waitFor(() => expect(mac.at(-1)).toEqual({ ...MIC, choices: [{ name: 'Bass DI', input: '', effect: 'reverb' }] }));
	expect(container.querySelector('[data-choice="Bass DI"]')?.textContent).toContain('Reverb');
	await fireEvent.click(getByText('Take Bass DI off'));
	await vi.waitFor(() => expect(mac.at(-1)).toMatchObject({ choices: [] }));
	expect(container.querySelector('.choice')).toBeNull();
});

it('removes a button, and Undo puts it back where it was', async () => {
	const { container, row, rows, page, getByText, queryByText } = await mount();
	await pressTap(row('Bass'));
	await fireEvent.click(getByText('Remove button'));
	expect(rows()).toEqual(['Drum', 'Mic']);
	expect(page()).toBeUndefined();
	expect(container.querySelector('.sidebar-section [role="status"]')?.textContent).toContain('Bass removed. Its folder in Live is untouched.');
	await fireEvent.click(getByText('Undo'));
	expect(rows()).toEqual(['Drum', 'Bass', 'Mic']);
	expect(queryByText('Undo')).toBeNull();
	await vi.waitFor(() => expect(mac).toEqual([DRUM, BASS_BUTTON, MIC]));
});

it('the arrow keys move a focused row, which keeps the focus', async () => {
	const { row, rows, rail } = await mount();
	row('Mic').focus();
	await fireEvent.keyDown(row('Mic'), { key: 'ArrowUp' });
	await vi.waitFor(() => expect(document.activeElement).toBe(row('Mic')));
	expect(rows()).toEqual(['Drum', 'Mic', 'Bass']);
	expect(rail()).toEqual(['Drum', 'Mic', 'Bass']);
	await fireEvent.keyDown(row('Drum'), { key: 'ArrowUp' });
	expect(rows()).toEqual(['Drum', 'Mic', 'Bass']);
});

describe('Choose another…', () => {
	async function picking() {
		const view = await mount();
		await pressTap(view.row('Bass'));
		await fireEvent.click(view.getByText('Choose another…'));
		await vi.waitFor(() => expect(view.tile('Round')).toBeTruthy());
		expect(settingsStore.open).toBe(false);
		expect(view.container.textContent).toContain('Pick a patch');
		return view;
	}
	const backOnPage = async ({ page, isOpen }: Awaited<ReturnType<typeof mount>>) => {
		await vi.waitFor(() => expect(page()).toBe('folder'));
		expect(settingsStore.section).toBe('sidebar');
		expect(isOpen()).toBe(false);
		expect(browserModeStore.pickingFor).toBeNull();
		expect(prepareForPreset).not.toHaveBeenCalled();
	};

	it('opens the browser on the folder, and the patch tapped is what the button loads', async () => {
		const view = await picking();
		await pressTap(view.tile('Round')!);
		await backOnPage(view);
		expect(sidebarStore.patchOf('b')).toMatchObject({ name: 'Round', folder: ['Warm'] });
		expect(view.container.textContent).toContain('A tap on Bass loads Round.');
	});

	it('the X goes back with nothing changed, and no other button plays meanwhile', async () => {
		const view = await picking();
		await pressTap(view.container.querySelector('.places-rail [data-sidebar-button="m"]')!);
		expect(browserModeStore.pickingFor).toBe('b');
		await fireEvent.click(view.getByLabelText('Back to the button'));
		await backOnPage(view);
		expect(sidebarStore.patchOf('b')).toMatchObject({ name: 'Sub' });
	});

	it('on a folder it slides out, the patch tapped is what letting go there loads; Clear takes it off', async () => {
		const view = await mount();
		await pressTap(view.row('Bass'));
		const hard = () => view.container.querySelector<HTMLElement>('[data-folder="Hard"]');
		await vi.waitFor(() => expect(hard()).toBeTruthy());
		await fireEvent.click(hard()!);
		await vi.waitFor(() => expect(view.tile('Acid')).toBeTruthy());
		await pressTap(view.tile('Acid')!);
		await backOnPage(view);
		expect(sidebarStore.folderPatchOf('b', ['Hard'])).toMatchObject({ name: 'Acid', folder: ['Hard'] });
		expect(sidebarStore.patchOf('b')).toMatchObject({ name: 'Sub' });
		await vi.waitFor(() => expect(hard()?.textContent).toContain('Acid'));
		await fireEvent.click(view.getByText('Clear'));
		expect(sidebarStore.folderPatchOf('b', ['Hard'])).toBeNull();
	});
});
