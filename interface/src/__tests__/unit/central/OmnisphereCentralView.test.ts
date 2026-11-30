/**
 * Omnisphere's Glide and Timbre sliders (2026-11-29), mounted against the
 * real v3 store holding Omnisphere as the rig's Live lists it
 * (docs/reference/instruments/dumps/Omnisphere.json: A..D Shape at 0,
 * A..D Timbre at 0.5).
 *
 * Pins that Glide writes "1 Glide Time" and that Timbre is relative: a drag
 * moves "1 A..D Shape" and "1 A..D Timbre" by the same amount from where
 * each stood, each clamped at its own end, and the slider stays where it is
 * left.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('$lib/api/simpleClient', () => ({ send: vi.fn() }));
vi.mock('$lib/utils/logger', () => ({
	logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

import { render, cleanup, fireEvent } from '@testing-library/svelte';
import { tick } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { send } from '$lib/api/simpleClient';
import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
import { replaceTree, _resetForTests, type TrackRecord, type DeviceRecord, type ParamRecord } from '$lib/stores/v3/normalized.svelte';
import OmnisphereCentralView from '$lib/components/v6/central/views/OmnisphereCentralView.svelte';
import OMNISPHERE from '../../../../../docs/reference/instruments/dumps/Omnisphere.json';

const sendMock = vi.mocked(send);
const TRACK = 'tracks/0';
const DEVICE = `${TRACK}/devices/0`;

const indexOf = (name: string) => OMNISPHERE.parameters.find((p) => p.name === name)!.index;
const SHAPES = ['A', 'B', 'C', 'D'].map((l) => indexOf(`1 ${l} Shape`));
const TIMBRES = ['A', 'B', 'C', 'D'].map((l) => indexOf(`1 ${l} Timbre`));

function track(): TrackRecord {
	const params = new SvelteMap<string, ParamRecord>();
	for (const p of OMNISPHERE.parameters) {
		const paramPath = `${DEVICE}/params/${p.index}`;
		params.set(paramPath, { paramPath, name: p.name, displayName: p.name, min: p.min, max: p.max, value: p.value, unit: '' });
	}
	const device: DeviceRecord = { devicePath: DEVICE, name: 'Omnisphere', className: 'AuPluginDevice', params, properties: new SvelteMap() };
	return {
		trackPath: TRACK,
		name: 'Omnisphere',
		color: 0x9a7cf2,
		mute: false,
		solo: false,
		arm: false,
		hasMidiInput: true,
		hasAudioInput: false,
		hasArrangementClips: false,
		isFoldable: false,
		foldState: false,
		groupTrackIndex: -1,
		role: 'synth',
		devices: new SvelteMap<string, DeviceRecord>([[DEVICE, device]]),
		slots: new SvelteMap()
	};
}

const instrument = { deviceIndex: 0, className: 'AuPluginDevice', name: 'Omnisphere', type: 'instrument' as const, devicePath: DEVICE };

/** The last value each parameter was sent, by index. */
function lastSent(): Map<number, number> {
	const out = new Map<number, number>();
	for (const [addr, args] of sendMock.mock.calls) {
		if (addr !== '/looping/v3/param/set') continue;
		const [path, value] = args as [string, number];
		out.set(Number(path.split('/').pop()), value);
	}
	return out;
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

const slider = (container: HTMLElement, param: string) =>
	container.querySelector<HTMLElement>(`[data-param="${param}"] [role="slider"]`)!;

beforeEach(() => {
	vi.clearAllMocks();
	_resetForTests();
	Element.prototype.setPointerCapture = () => {};
	Element.prototype.releasePointerCapture = () => {};
	// A 200px slider: 40px of travel is 0.2 of the rail.
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
		x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 200, width: 100, height: 200, toJSON: () => ({})
	} as DOMRect);
	replaceTree(7, [track()]);
	selectedTrackStore.handleTrackSelected(0);
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe('OmnisphereCentralView — Glide and Timbre', () => {
	it('Glide writes 1 Glide Time (param 27) and nothing else', async () => {
		const { container } = render(OmnisphereCentralView, { props: { instrument } });
		await tick();
		await drag(slider(container, 'glide-time'), 150, 110);
		const sent = lastSent();
		expect([...sent.keys()]).toEqual([27]);
		expect(sent.get(27)).toBeCloseTo(0.2, 5);
	});

	it('Timbre starts at centre and moves the four Shapes and four Timbres by the same amount, each from its own value', async () => {
		const { container } = render(OmnisphereCentralView, { props: { instrument } });
		await tick();
		const timbre = slider(container, 'timbre');
		expect(Number(timbre.getAttribute('aria-valuenow'))).toBe(0.5);

		await drag(timbre, 150, 110); // up 0.2
		const sent = lastSent();
		expect([...sent.keys()].sort((a, b) => a - b)).toEqual([28, 29, 30, 31, 32, 33, 34, 35]);
		for (const i of SHAPES) expect(sent.get(i)).toBeCloseTo(0.2, 5);
		for (const i of TIMBRES) expect(sent.get(i)).toBeCloseTo(0.7, 5);
		// It stays where it was left.
		expect(Number(timbre.getAttribute('aria-valuenow'))).toBeCloseTo(0.7, 5);
	});

	it('a second drag starts from where the first left it, and an end clamps only the parameter that reaches it', async () => {
		const { container } = render(OmnisphereCentralView, { props: { instrument } });
		await tick();
		const timbre = slider(container, 'timbre');
		await drag(timbre, 150, 110); // up 0.2: Shapes 0.2, Timbres 0.7
		sendMock.mockClear();
		await drag(timbre, 50, 120); // down 0.35 from 0.7
		const sent = lastSent();
		for (const i of SHAPES) expect(sent.get(i)).toBe(0); // 0.2 - 0.35, clamped
		for (const i of TIMBRES) expect(sent.get(i)).toBeCloseTo(0.35, 5);
		expect(Number(timbre.getAttribute('aria-valuenow'))).toBeCloseTo(0.35, 5);
	});
});
