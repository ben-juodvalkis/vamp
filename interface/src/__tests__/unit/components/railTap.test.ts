/**
 * The browser's sidebar and tiles under a finger, in the real browser
 * component: a tap on a folder button loads its patch and opens at its top, a take
 * closes the browser (ADR-577), and an audio button makes its track (ADR-578).
 * Setting the buttons up is `settings/sidebarSection.test.ts`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/services/trackPreparation', () => ({ prepareForPreset: vi.fn(), discardTrack: vi.fn(), NEW_TRACK_TARGET: 'new' }));
vi.mock('$lib/utils/logger', () => ({
	logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

import { cleanup, fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import DrillDownBrowser from '$lib/components/v6/browser/DrillDownBrowser.v6.svelte';
import { slideIndexAt, slideLayout } from '$lib/components/v6/browser/slideOut.svelte';
import { HOLD_MS } from '$lib/actions/pressMachine';
import { discardTrack, prepareForPreset } from '$lib/services/trackPreparation';
import { audioPart } from '$lib/services/audioPart.svelte';
import { clearPlacesIndexCache } from '$lib/services/adapters/placesAdapter';
import { session } from '$lib/stores/session.svelte';
import { replaceTree } from '$lib/stores/v3/normalized.svelte';
import { browserModeStore } from '$lib/stores/v6/browserModeStore.svelte';
import { browserNavigationStore } from '$lib/stores/v6/browserNavigationStore.svelte';
import { recentInstrumentsStore } from '$lib/stores/v6/recentInstrumentsStore.svelte';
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
const discard = vi.mocked(discardTrack);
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
	/** Into a folder from the level above it. */
	const walk = async (name: string) => {
		const folder = () => [...view.container.querySelectorAll('.folder-tile')].find((t) => t.textContent?.includes(name));
		await vi.waitFor(() => expect(folder()).toBeTruthy());
		await pressTap(folder()!);
	};
	return { ...view, button, tile, walk, isOpen: () => !!view.container.querySelector('.pane') };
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
	audioPart._resetForTests();
	sidebarStore._resetForTests();
	triggeredSlotsStore.clear();
	browserModeStore.setBrowseMode('midi');
	browserNavigationStore.clearVendorNavigationState();
	replaceTree(1, [track('tracks/1'), track('tracks/2')] as never);
	session.selectTrackOptimistically(2);
	mac = { buttons: [DRUM, BASS_BUTTON, MIC], got: [] };
	prepare.mockReset().mockResolvedValue({ trackPath: 'tracks/3', trackIndex: 3, wasCreated: true, requestId: 'made' });
	discard.mockReset().mockResolvedValue(true);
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
	browserModeStore.endPick();
	vi.unstubAllGlobals();
});

describe('a tap on a folder button with a patch', () => {
	it('loads the patch and opens the browser at the top of its folder, preparing no other track', async () => {
		const { button, tile, walk, isOpen } = await mount();
		await pressTap(button('Bass'));
		await vi.waitFor(() => expect(tile('Moog')).toBeTruthy());
		expect(isOpen()).toBe(true);
		expect(tile('Round')).toBeUndefined();
		expect(loads()).toEqual([['midi', '/lib/Bass/Warm/Sub.adg', 'tracks/2']]);
		await walk('Warm');
		await vi.waitFor(() => expect(tile('Sub')?.classList.contains('loaded')).toBe(true));
	});

	it('then a pick loads and closes the browser, unless it is locked', async () => {
		const { button, tile, walk, isOpen } = await mount();
		await pressTap(button('Bass'));
		await walk('Warm');
		await vi.waitFor(() => expect(tile('Round')).toBeTruthy());
		browserModeStore.isLocked = true;
		await pressTap(tile('Round')!);
		await vi.waitFor(() => expect(loads().at(-1)?.[1]).toBe('/lib/Bass/Warm/Round.adg'));
		expect(isOpen()).toBe(true);
		browserModeStore.isLocked = false;
		await pressTap(tile('Sub')!);
		expect(isOpen()).toBe(false);
	});

	it('goes back to the top on a tap from further in, and closes on one there, loading nothing again', async () => {
		const { button, tile, walk, isOpen } = await mount();
		await pressTap(button('Bass'));
		await walk('Warm');
		await vi.waitFor(() => expect(tile('Round')).toBeTruthy());
		await pressTap(button('Bass'));
		await vi.waitFor(() => expect(tile('Moog')).toBeTruthy());
		expect(isOpen()).toBe(true);
		await pressTap(button('Bass'));
		expect(isOpen()).toBe(false);
		// Walking in readies a track, as from any top (ADR-397); no sound loads twice.
		expect(loads().map((c) => c[1]).filter(Boolean)).toEqual(['/lib/Bass/Warm/Sub.adg']);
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
	mac.buttons = [BASS_BUTTON, { ...button('h', 'Bass'), name: 'Acid line', folder: ['Hard'], patch: acid }];
	const { button: named, tile } = await mount();
	await pressTap(named('Bass'));
	await vi.waitFor(() => expect(tile('Moog')).toBeTruthy());
	await pressTap(named('Acid line'));
	await vi.waitFor(() => expect(tile('Acid')).toBeTruthy());
	expect(tile('Moog')).toBeUndefined();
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

describe("Recent, in the browser's bar (ADR-584)", () => {
	const recent = (view: HTMLElement) => view.querySelector<HTMLElement>('.bar .recent');

	it('is not in the sidebar, and is in the bar once something was loaded', async () => {
		const { container, button, tile } = await mount();
		expect(container.querySelector('.places-rail')?.textContent).not.toContain('Recent');
		await pressTap(button('Drum'));
		expect(recent(container)).toBeNull();
		await pressTap(button('Bass'));
		await vi.waitFor(() => expect(tile('Moog')).toBeTruthy());
		recentInstrumentsStore.addInstrument(bass('Moog') as never, 'place:bass');
		await vi.waitFor(() => expect(recent(container)).not.toBeNull());
	});

	it('shows the list, and a second tap goes back to the folder, loading nothing', async () => {
		recentInstrumentsStore.addInstrument(bass('Moog') as never, 'place:bass');
		const { container, button, tile, walk, isOpen } = await mount();
		await pressTap(button('Bass'));
		await walk('Warm');
		await vi.waitFor(() => expect(tile('Round')).toBeTruthy());
		const before = loads().length;
		await fireEvent.click(recent(container)!);
		await vi.waitFor(() => expect(tile('Moog')).toBeTruthy());
		expect(tile('Round')).toBeUndefined();
		expect(container.querySelector('.crumbs')?.textContent?.trim()).toBe('Bass');
		await fireEvent.click(recent(container)!);
		await vi.waitFor(() => expect(tile('Round')).toBeTruthy());
		expect(isOpen()).toBe(true);
		expect(loads()).toHaveLength(before);
	});
});

describe("the path in the browser's bar", () => {
	it('makes a button of each folder above, and none of the one you are in', async () => {
		const { container, button, tile, walk } = await mount();
		await pressTap(button('Bass'));
		await walk('Warm');
		await vi.waitFor(() => expect(tile('Round')).toBeTruthy());
		const names = (selector: string) => [...container.querySelectorAll(selector)].map((c) => c.textContent?.trim());
		expect(names('button.crumb')).toEqual(['Bass']);
		expect(names('.crumb[aria-current]')).toEqual(['Warm']);
		await fireEvent.click(container.querySelector('button.crumb')!);
		await vi.waitFor(() => expect(tile('Moog')).toBeTruthy());
		expect(names('button.crumb')).toEqual([]);
		expect(names('.crumb[aria-current]')).toEqual(['Bass']);
	});
});

describe('one press on the sidebar (ADR-585)', () => {
	const at = (x: number, y = 50) => ({ pointerId: 1, pointerType: 'touch', clientX: x, clientY: y });
	const squares = (view: HTMLElement) => [...view.querySelectorAll('.slide-tile span')].map((t) => t.textContent?.trim());
	const files = () => loads().map((c) => c[1]).filter(Boolean);
	const ROWS: Record<string, number> = { Drum: 0, Bass: 100, Mic: 200 };
	const ACID: DefaultPatch = { ...bass('Hard/Acid'), folder: ['Hard'] };

	/** Down on a button, laid out where a real sidebar would have it. */
	async function down(name: string) {
		const view = await mount();
		for (const [n, top] of Object.entries(ROWS)) {
			const node = view.button(n);
			if (node) node.getBoundingClientRect = () => new DOMRect(16, top, 120, 99);
		}
		await fireEvent.pointerDown(view.button(name), at(60, ROWS[name] + 50));
		return view;
	}
	async function slidOut() {
		const view = await down('Bass');
		await fireEvent.pointerMove(window, at(100, 150));
		await vi.waitFor(() => expect(squares(view.container)).toEqual(['Warm', 'Hard']));
		return view;
	}

	it('lights the button at the touch, and brings its folders out without waiting for a move', async () => {
		const { container, button: named } = await down('Bass');
		expect(named('Bass').classList.contains('sliding')).toBe(true);
		await vi.waitFor(() => expect(squares(container)).toEqual(['Warm', 'Hard']), { timeout: 100, interval: 5 });
		await fireEvent.pointerUp(window, at(60, 150));
		await tick();
		expect(named('Bass').classList.contains('sliding')).toBe(false);
		expect(squares(container)).toEqual([]);
	});

	it('opens the folder the finger lifts on and loads the first preset in it, not the button\'s patch', async () => {
		const { container, tile } = await slidOut();
		await fireEvent.pointerMove(window, at(300, 150));
		expect(container.querySelector('.slide-tile.over span')?.textContent).toBe('Hard');
		await fireEvent.pointerUp(window, at(300, 150));
		await vi.waitFor(() => expect(tile('Acid')?.classList.contains('loaded')).toBe(true));
		expect(squares(container)).toEqual([]);
		expect(files()).toEqual(['/lib/Bass/Hard/Acid.adg']);
	});

	it("loads the folder's own patch where it has one, and opens on it", async () => {
		mac.buttons = [DRUM, { ...BASS_BUTTON, folderPatches: [{ path: ['Warm'], patch: { ...bass('Warm/Round'), folder: ['Warm'] } }] }, MIC];
		const { container, tile } = await slidOut();
		expect([...container.querySelectorAll('.slide-tile small')].map((n) => n.textContent)).toEqual(['Round', 'Acid']);
		await fireEvent.pointerUp(window, at(200, 150));
		await vi.waitFor(() => expect(tile('Round')?.classList.contains('loaded')).toBe(true));
		expect(loads()).toEqual([['midi', '/lib/Bass/Warm/Round.adg', 'tracks/2']]);
	});

	it('opens on the folder let go on when its patch is further inside', async () => {
		const deep = { ...bass('Hard/Deep/Growl'), folder: ['Hard', 'Deep'] };
		mac.buttons = [DRUM, { ...BASS_BUTTON, folderPatches: [{ path: ['Hard'], patch: deep }] }, MIC];
		const { container, tile } = await slidOut();
		await fireEvent.pointerUp(window, at(300, 150));
		await vi.waitFor(() => expect(files()).toEqual(['/lib/Bass/Hard/Deep/Growl.adg']));
		await vi.waitFor(() => expect(tile('Acid')).toBeTruthy());
		expect([...container.querySelectorAll('.crumb[aria-current]')].map((n) => n.textContent?.trim())).toEqual(['Hard']);
	});

	it('loads it from a closed browser that was left on Clip', async () => {
		browserModeStore.setBrowseMode('audio');
		mac.buttons = [DRUM, { ...BASS_BUTTON, folderPatches: [{ path: ['Hard'], patch: ACID }] }, MIC];
		await slidOut();
		await fireEvent.pointerUp(window, at(300, 150));
		await vi.waitFor(() => expect(files()).toEqual(['/lib/Bass/Hard/Acid.adg']));
	});

	it('does nothing when the finger lifts away from everything', async () => {
		const { container, isOpen } = await slidOut();
		await fireEvent.pointerUp(window, at(700, 700));
		await tick();
		expect(squares(container)).toEqual([]);
		expect(isOpen()).toBe(false);
		expect(loads()).toEqual([]);
	});

	it('goes away with a cancelled touch', async () => {
		const { container, isOpen } = await slidOut();
		await fireEvent.pointerCancel(window, at(300, 150));
		await tick();
		expect(squares(container)).toEqual([]);
		expect(isOpen()).toBe(false);
	});

	it('slides on to another button, whose folders come out and whose patch a lift loads', async () => {
		const { container, button: named, tile } = await down('Drum');
		await fireEvent.pointerMove(window, at(60, 150));
		expect(named('Bass').classList.contains('sliding')).toBe(true);
		expect(named('Drum').classList.contains('sliding')).toBe(false);
		await vi.waitFor(() => expect(squares(container)).toEqual(['Warm', 'Hard']));
		await fireEvent.pointerUp(window, at(60, 150));
		await vi.waitFor(() => expect(tile('Moog')).toBeTruthy());
		expect(files()).toEqual(['/lib/Bass/Warm/Sub.adg']);
	});

	it('ignores a second finger', async () => {
		const { button: named } = await down('Drum');
		await fireEvent.pointerDown(named('Bass'), { ...at(60, 150), pointerId: 2 });
		await fireEvent.pointerUp(window, { ...at(60, 150), pointerId: 2 });
		await tick();
		expect(loads()).toEqual([]);
	});

	describe('the track a touch makes', () => {
		// The selected track has a clip, so it cannot take another sound.
		beforeEach(() => {
			const slots = new Map([['tracks/2/slots/0', { slotPath: 'tracks/2/slots/0', state: 'stopped' }]]);
			replaceTree(2, [track('tracks/1'), track('tracks/2', { slots })] as never);
			session.selectTrackOptimistically(2);
		});

		it('is there before the finger lifts, and takes what it lifts on', async () => {
			await down('Bass');
			expect(loads()).toEqual([['midi', '', 'new']]);
			await fireEvent.pointerUp(window, at(60, 150));
			await vi.waitFor(() => expect(loads()).toHaveLength(2));
			expect(loads()[1]).toEqual(['midi', '/lib/Bass/Warm/Sub.adg', 'tracks/3']);
		});

		it('is one track, however slow Live is and however many buttons are crossed', async () => {
			let made = (_: { trackPath: string; trackIndex: number; wasCreated: boolean; requestId: string }) => {};
			prepare.mockReturnValueOnce(new Promise((resolve) => (made = resolve)));
			await down('Drum');
			await fireEvent.pointerMove(window, at(60, 150));
			await fireEvent.pointerUp(window, at(60, 150));
			await tick();
			expect(loads()).toEqual([['midi', '', 'new']]);
			made({ trackPath: 'tracks/3', trackIndex: 3, wasCreated: true, requestId: 'made' });
			await vi.waitFor(() => expect(loads()).toHaveLength(2));
			expect(loads()[1]).toEqual(['midi', '/lib/Bass/Warm/Sub.adg', 'tracks/3']);
		});

		it('is an audio track on an audio button, once', async () => {
			await down('Mic');
			expect(loads()).toEqual([['audio', '', 'new']]);
			await fireEvent.pointerUp(window, at(60, 250));
			await tick();
			expect(loads()).toHaveLength(1);
		});

		it('is set up as the track the finger lifts on, out of the audio button (ADR-586)', async () => {
			const choices = [{ name: 'Guitar', input: '', effect: '' as const }, { name: 'Voice', input: '', effect: '' as const }];
			mac.buttons = [DRUM, BASS_BUTTON, { ...MIC, choices }];
			const play = vi.spyOn(audioPart, 'play');
			const { container } = await down('Mic');
			await fireEvent.pointerMove(window, at(100, 250));
			await vi.waitFor(() => expect(squares(container)).toEqual(['Guitar', 'Voice']));
			await fireEvent.pointerUp(window, at(300, 250));
			expect(play.mock.lastCall?.[1]).toEqual(choices[1]);
			await play.mock.results.at(-1)!.value;
			expect(loads()).toEqual([['audio', '', 'new']]);
			expect(discard).not.toHaveBeenCalled();
			play.mockRestore();
		});

		it('goes when the finger lifts off the audio button on nothing', async () => {
			await down('Mic');
			await fireEvent.pointerUp(window, at(700, 700));
			await vi.waitFor(() => expect(discard.mock.calls).toEqual([['made']]));
		});

		it('is an audio track when the finger slides on to one and lifts', async () => {
			await down('Bass');
			await fireEvent.pointerMove(window, at(60, 250));
			expect(loads()).toHaveLength(1);
			await fireEvent.pointerUp(window, at(60, 250));
			await vi.waitFor(() => expect(loads().at(-1)).toEqual(['audio', '', 'new']));
			// The MIDI track goes first: it is before the audio one, which would move.
			expect(discard.mock.calls).toEqual([['made']]);
			expect(discard.mock.invocationCallOrder[0]).toBeLessThan(prepare.mock.invocationCallOrder[1]);
		});

		it('goes again when the finger lifts on nothing, or the touch is cancelled', async () => {
			await down('Bass');
			await fireEvent.pointerUp(window, at(700, 700));
			await vi.waitFor(() => expect(discard.mock.calls).toEqual([['made']]));
			cleanup();
			await down('Bass');
			await fireEvent.pointerCancel(window, at(60, 150));
			await vi.waitFor(() => expect(discard).toHaveBeenCalledTimes(2));
		});

		it('is the next touch\'s when that one comes before Live has made it', async () => {
			let made = (_: { trackPath: string; trackIndex: number; wasCreated: boolean; requestId: string }) => {};
			prepare.mockReturnValueOnce(new Promise((resolve) => (made = resolve)));
			const { button: named } = await down('Drum');
			await fireEvent.pointerUp(window, at(700, 700));
			await fireEvent.pointerDown(named('Bass'), at(60, 150));
			made({ trackPath: 'tracks/3', trackIndex: 3, wasCreated: true, requestId: 'made' });
			await fireEvent.pointerUp(window, at(60, 150));
			await vi.waitFor(() => expect(loads()).toEqual([['midi', '', 'new'], ['midi', '/lib/Bass/Warm/Sub.adg', 'tracks/3']]));
			expect(discard).not.toHaveBeenCalled();
		});

		it('stays where the finger lifts on a button or a folder, whatever a later press does', async () => {
			const { button: named } = await slidOut();
			await fireEvent.pointerUp(window, at(300, 150));
			await tick();
			await fireEvent.pointerDown(named('Mic'), at(60, 250));
			await fireEvent.pointerUp(window, at(60, 250));
			await new Promise((resolve) => setTimeout(resolve, 20));
			expect(discard).not.toHaveBeenCalled();
		});

		it('an audio track goes when the finger slides off its button, and the MIDI one comes after', async () => {
			let gone = (_: boolean) => {};
			discard.mockReturnValueOnce(new Promise((resolve) => (gone = resolve)));
			await down('Mic');
			await fireEvent.pointerMove(window, at(60, 150));
			await fireEvent.pointerUp(window, at(60, 150));
			await vi.waitFor(() => expect(discard).toHaveBeenCalledTimes(1));
			expect(loads()).toEqual([['audio', '', 'new']]);
			gone(true);
			await vi.waitFor(() => expect(loads()).toHaveLength(3));
			expect(loads().slice(1)).toEqual([['midi', '', 'new'], ['midi', '/lib/Bass/Warm/Sub.adg', 'tracks/3']]);
			expect(discard).toHaveBeenCalledTimes(1);
		});
	});
});

it('the slide-out wraps to the screen and stays above its foot', () => {
	const low = { left: 16, right: 136, top: 900, bottom: 1000 };
	const layout = slideLayout(low, 14, { width: 1366, height: 1024 });
	expect(layout).toEqual({ left: 142, top: 802, columns: 11, fits: 14 });
	expect(slideIndexAt(layout, 150, 850)).toBe(0);
	expect(slideIndexAt(layout, 150, 950)).toBe(11);
	expect(slideIndexAt(layout, 1000, 950)).toBe(-1);
});
