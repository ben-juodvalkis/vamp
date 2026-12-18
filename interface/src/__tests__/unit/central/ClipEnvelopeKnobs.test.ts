/**
 * The Clip view's Attack and Release knobs and Clip Envelope (ADR-572): the
 * first drag loads the device, once however many frames follow, and what each
 * knob reached is written when the device shows up.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('$app/environment', () => ({ browser: true, dev: false, building: false, version: 'test' }));
// The theme store asks for the system's light or dark as it loads.
vi.hoisted(() => {
	window.matchMedia = ((media: string) => ({ media, matches: false, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});
vi.mock('$lib/api/simpleClient', () => ({ send: vi.fn(() => Promise.resolve()) }));
vi.mock('$lib/utils/logger', () => ({
	logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

import { render, cleanup, fireEvent } from '@testing-library/svelte';
import { tick } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import type { OSCArg } from '$lib/types/osc';
import { send } from '$lib/api/simpleClient';
import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
import { replaceTree, _resetForTests, type TrackRecord, type DeviceRecord, type ParamRecord } from '$lib/stores/v3/normalized.svelte';
import { handleFocusedClipPath } from '$lib/stores/session.svelte';
import { clipPropertiesStore } from '$lib/stores/v6/clipPropertiesStore.svelte';
import ClipCentralView from '$lib/components/v6/central/views/ClipCentralView.svelte';

const sendMock = vi.mocked(send);
const TRACK = 'tracks/0';

function device(index: number, name: string, className: string, values: Record<string, number>): DeviceRecord {
	const devicePath = `${TRACK}/devices/${index}`;
	const params = new SvelteMap<string, ParamRecord>();
	Object.entries(values).forEach(([n, value], i) => {
		const paramPath = `${devicePath}/params/${i}`;
		params.set(paramPath, { paramPath, name: n, displayName: n, min: 0, max: 100, value, unit: '' });
	});
	return { devicePath, name, className, params, properties: new SvelteMap<string, OSCArg>() };
}

function track(devices: DeviceRecord[]): TrackRecord {
	return {
		trackPath: TRACK, name: 'Clap', color: 0x5ec8ff, mute: false, solo: false, arm: false,
		hasMidiInput: true, hasAudioInput: false, hasArrangementClips: false,
		isFoldable: false, foldState: false, groupTrackIndex: -1, role: 'perc',
		devices: new SvelteMap(devices.map((d) => [d.devicePath, d])), slots: new SvelteMap()
	};
}

const DRUMS = device(0, 'Kit', 'DrumGroupDevice', { 'Device On': 1 });
const envelope = (attack = 0, release = 100) =>
	device(1, 'Clip Envelope Exponential', 'MxDeviceAudioEffect', { 'Device On': 1, Attack: attack, Release: release });
const LOAD = [TRACK, '', '', 'place:Vamp Devices', 'Clip Envelope/Clip Envelope Exponential.amxd'];

function knob(container: HTMLElement, name: string): HTMLElement {
	const el = container.querySelector<HTMLElement>(`[data-clip-envelope] [role="slider"][aria-label^="${name}"]`);
	if (!el) throw new Error(`no ${name} knob`);
	return el;
}

async function drag(el: HTMLElement, fromY: number, toY: number) {
	const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
	await fireEvent.pointerDown(el, { clientX: 50, clientY: fromY, pointerId: 1 });
	await fireEvent.pointerMove(el, { clientX: 50, clientY: (fromY + toY) / 2, pointerId: 1 });
	await frame();
	await fireEvent.pointerMove(el, { clientX: 50, clientY: toY, pointerId: 1 });
	await frame();
	await fireEvent.pointerUp(el, { clientX: 50, clientY: toY, pointerId: 1 });
	await tick();
}

const calls = (address: string) => sendMock.mock.calls.filter(([a]) => a === address).map(([, args]) => args as unknown[]);

beforeEach(() => {
	vi.clearAllMocks();
	_resetForTests();
	Element.prototype.setPointerCapture = () => {};
	Element.prototype.releasePointerCapture = () => {};
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
		x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 200, width: 100, height: 200, toJSON: () => ({})
	} as DOMRect);
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

async function show(devices: DeviceRecord[]) {
	replaceTree(3, [track(devices)]);
	selectedTrackStore.handleTrackSelected(0);
	const { container } = render(ClipCentralView);
	await tick();
	return container;
}

describe("the Clip view's Attack and Release", () => {
	it('rests where the device changes nothing, and loads nothing until a knob moves', async () => {
		const container = await show([DRUMS]);
		expect(Number(knob(container, 'Attack').getAttribute('aria-valuenow'))).toBe(0);
		expect(Number(knob(container, 'Release').getAttribute('aria-valuenow'))).toBe(100);
		expect(calls('/looping/v3/device/load')).toEqual([]);
	});

	it('loads the device once over two drags and writes both knobs when it arrives', async () => {
		const container = await show([DRUMS]);
		await drag(knob(container, 'Release'), 40, 100);
		await drag(knob(container, 'Attack'), 180, 120);
		expect(calls('/looping/v3/device/load')).toEqual([LOAD]);
		expect(calls('/looping/v3/param/set')).toEqual([]);

		replaceTree(4, [track([DRUMS, envelope()])]);
		await tick();
		const sets = new Map(calls('/looping/v3/param/set').map(([p, v]) => [p, Number(v)]));
		expect([...sets.keys()].sort()).toEqual([`${TRACK}/devices/1/params/1`, `${TRACK}/devices/1/params/2`]);
		expect(sets.get(`${TRACK}/devices/1/params/1`)).toBeGreaterThan(0);
		expect(sets.get(`${TRACK}/devices/1/params/2`)).toBeLessThan(100);

		await drag(knob(container, 'Release'), 40, 60);
		expect(calls('/looping/v3/device/load')).toHaveLength(1);
	});

	it('moves the device the track already has', async () => {
		const container = await show([DRUMS, envelope(20, 60)]);
		expect(Number(knob(container, 'Release').getAttribute('aria-valuenow'))).toBe(60);
		await drag(knob(container, 'Release'), 40, 100);
		expect(calls('/looping/v3/device/load')).toEqual([]);
		expect(calls('/looping/v3/param/set').length).toBeGreaterThan(0);
		expect(calls('/looping/v3/param/set').every(([p]) => p === `${TRACK}/devices/1/params/2`)).toBe(true);
	});

	it('lets the next drag try again when a load never lands', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		try {
			const container = await show([DRUMS]);
			await drag(knob(container, 'Release'), 40, 100);
			vi.advanceTimersByTime(5000);
			await tick();
			expect(Number(knob(container, 'Release').getAttribute('aria-valuenow'))).toBe(100);
			await drag(knob(container, 'Release'), 40, 100);
			expect(calls('/looping/v3/device/load')).toHaveLength(2);
		} finally {
			vi.useRealTimers();
		}
	});
});

describe("the Clip view's split circle", () => {
	it('keeps the first half of the loop from the left, the second from the right', async () => {
		const clip = `${TRACK}/slots/0/clip`;
		handleFocusedClipPath(clip);
		clipPropertiesStore.handleBatchProperties({ loop_start: 4, loop_end: 12 });
		try {
			const container = await show([DRUMS]);
			const [left, right] = container.querySelectorAll<HTMLElement>('.halves button');
			await fireEvent.keyDown(left, { key: 'Enter' });
			expect(sendMock.mock.lastCall).toEqual(['/looping/v3/clip/set/loop_end', [clip, 8]]);
			await fireEvent.keyDown(right, { key: 'Enter' });
			expect(sendMock.mock.lastCall).toEqual(['/looping/v3/clip/set/loop_start', [clip, 8]]);
		} finally {
			handleFocusedClipPath('');
		}
	});
});
