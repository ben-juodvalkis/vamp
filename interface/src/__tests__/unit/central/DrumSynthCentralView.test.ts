/**
 * DrumSynthCentralView — the Drum Synth row on one Drum Synth, by NAME.
 *
 * The fixture is the parameter list Live itself gave
 * (`docs/reference/instruments/dumps/Drum_Synth.json`), so a control that
 * names a parameter Live does not list fails here. What can go wrong that
 * the kit's tests do not see: the pitch parameter follows the sound, and a
 * tap on Type or Model is several writes whose order is heard.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('$lib/api/simpleClient', () => ({
	send: vi.fn()
}));

vi.mock('$lib/utils/logger', () => ({
	logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

import { render, cleanup } from '@testing-library/svelte';
import { tick } from 'svelte';
import DRUM_SYNTH from '../../../../../docs/reference/instruments/dumps/Drum_Synth.json';
import { SvelteMap } from 'svelte/reactivity';
import type { OSCArg } from '$lib/types/osc';
import { send } from '$lib/api/simpleClient';
import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
import { replaceTree, _resetForTests, type TrackRecord, type DeviceRecord, type ParamRecord } from '$lib/stores/v3/normalized.svelte';
import DrumSynthCentralView from '$lib/components/v6/central/views/DrumSynthCentralView.svelte';

const sendMock = send as unknown as ReturnType<typeof vi.fn>;
const DEVICE = 'tracks/0/devices/0';
const INSTRUMENT = { deviceIndex: 0, className: 'DrumSynth', name: 'Drum Synth', type: 'instrument' as const, devicePath: DEVICE };

const LIST = DRUM_SYNTH.parameters as { name: string; min: number; max: number }[];
const path = (name: string) => `${DEVICE}/params/${LIST.findIndex((p) => p.name === name)}`;

/** A Drum Synth at `values`, the rest at the bottom of their range but pitch, at its middle. */
function drumSynthTrack(values: Record<string, number>): TrackRecord {
	const params = new SvelteMap<string, ParamRecord>();
	for (const { name, min, max } of LIST) {
		const value = values[name] ?? (name === 'Tune' ? 0.5 : name === 'Transpose' ? 0 : min);
		params.set(path(name), { paramPath: path(name), name, displayName: name, min, max, value, unit: '' });
	}
	const device: DeviceRecord = {
		devicePath: DEVICE,
		name: 'Drum Synth',
		className: 'DrumSynth',
		params,
		properties: new SvelteMap<string, OSCArg>()
	};
	return {
		trackPath: 'tracks/0',
		name: 'Kick',
		color: 0xff3636,
		mute: false,
		solo: false,
		arm: false,
		hasMidiInput: true,
		hasAudioInput: false,
		hasArrangementClips: false,
		isFoldable: false,
		foldState: false,
		groupTrackIndex: -1,
		role: '',
		devices: new SvelteMap<string, DeviceRecord>([[DEVICE, device]]),
		slots: new SvelteMap()
	};
}

function slider(container: HTMLElement, title: string): HTMLElement {
	const el = Array.from(container.querySelectorAll<HTMLElement>('[role="slider"]')).find((s) =>
		s.getAttribute('aria-label')?.startsWith(`${title}:`)
	);
	if (!el) throw new Error(`no slider titled ${title}`);
	return el;
}

const SLIDER_HEIGHT = 200;
function pointer(el: HTMLElement, type: string, clientX: number, clientY: number) {
	const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY });
	Object.defineProperty(ev, 'pointerId', { value: 1 });
	el.dispatchEvent(ev);
}
function drag(el: HTMLElement, from: [number, number], to: [number, number]) {
	pointer(el, 'pointerdown', from[0], from[1]);
	pointer(el, 'pointermove', to[0], to[1]);
	pointer(el, 'pointerup', to[0], to[1]);
}
function paramSets(): unknown[][] {
	return sendMock.mock.calls.filter(([addr]) => addr === '/looping/v3/param/set').map(([, args]) => args as unknown[]);
}

/** The writes since the last look, as [parameter, value]. */
function writes(): [string, number][] {
	const sets = paramSets().map(([p, v]) => [LIST[Number(String(p).split('/').pop())].name, v as number] as [string, number]);
	sendMock.mockClear();
	return sets;
}
const valueOf = (container: HTMLElement, title: string) => Number(slider(container, title).getAttribute('aria-valuenow'));
const button = (container: HTMLElement, part: 'Type' | 'Model') =>
	container.querySelector<HTMLElement>(`button[aria-label^="${part}:"]`)!;

async function mount(values: Record<string, number>) {
	replaceTree(5, [drumSynthTrack(values)]);
	selectedTrackStore.handleTrackSelected(0);
	const { container } = render(DrumSynthCentralView, { props: { instrument: INSTRUMENT } });
	await tick();
	sendMock.mockClear();
	return container as HTMLElement;
}
async function tap(container: HTMLElement, part: 'Type' | 'Model') {
	const el = button(container, part);
	pointer(el, 'pointerdown', 10, 10);
	pointer(el, 'pointerup', 10, 10);
	await tick();
}

describe('DrumSynthCentralView — the Drum Synth row by name', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		_resetForTests();
		HTMLElement.prototype.setPointerCapture = vi.fn();
		HTMLElement.prototype.releasePointerCapture = vi.fn();
		vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
			x: 0, y: 0, top: 0, left: 0, right: 100, bottom: SLIDER_HEIGHT,
			width: 100, height: SLIDER_HEIGHT, toJSON: () => ({})
		} as DOMRect);
	});
	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
	});

	it("draws the kit's controls and names the sound", async () => {
		const container = await mount({ 'Sound Type': 3, 'HiHat Model': 1 });
		for (const title of ['Trnsp', 'Gain', 'Vol', 'Timbre']) expect(slider(container, title)).toBeTruthy();
		expect(button(container, 'Type').getAttribute('aria-label')).toBe('Type: HiHat');
		expect(button(container, 'Model').getAttribute('aria-label')).toBe('Model: HiHat Digi');
		expect(container.querySelectorAll('.vm-none, .vm-held')).toHaveLength(0);
	});

	it('Trnsp reads and moves Transpose on a kick', async () => {
		const container = await mount({ Transpose: 7, Tune: 0.25 });
		expect(valueOf(container, 'Trnsp')).toBe(7);
		drag(slider(container, 'Trnsp'), [50, 100], [50, 60]);
		const sets = writes();
		expect(sets.length).toBeGreaterThan(0);
		expect(new Set(sets.map(([name]) => name))).toEqual(new Set(['Transpose']));
		expect(sets.at(-1)![1]).toBeGreaterThan(7);
	});

	it('Trnsp reads and moves Tune on a hi-hat, not the leftover under it', async () => {
		const container = await mount({ 'Sound Type': 3, Transpose: -6, Tune: 0.25 });
		expect(valueOf(container, 'Trnsp')).toBe(-12);
		drag(slider(container, 'Trnsp'), [50, 100], [50, 60]);
		const sets = writes();
		expect(new Set(sets.map(([name]) => name))).toEqual(new Set(['Tune']));
		expect(sets.at(-1)![1]).toBeGreaterThan(0.25);
		expect(sets.at(-1)![1]).toBeLessThanOrEqual(1);
	});

	it('Trnsp moves a Tune by whole steps and brings it back to its own place', async () => {
		const container = await mount({ 'Sound Type': 4, Tune: 0.6722 }); // a Clap TR at 8.27
		expect(valueOf(container, 'Trnsp')).toBe(8);
		drag(slider(container, 'Trnsp'), [50, 100], [50, 80]);
		const steps = (writes().at(-1)![1] - 0.6722) * 48;
		expect(Math.round(steps)).toBeGreaterThan(0);
		expect(steps).toBeCloseTo(Math.round(steps), 6);
		await tick();
		drag(slider(container, 'Trnsp'), [50, 80], [50, 100]);
		expect(writes().at(-1)![1]).toBeCloseTo(0.6722, 6);
		await tick();
		expect(valueOf(container, 'Trnsp')).toBe(8);
	});

	it('Gain moves Volume', async () => {
		const container = await mount({ Volume: 0.8 });
		drag(slider(container, 'Gain'), [50, 100], [50, 140]);
		const sets = writes();
		expect(new Set(sets.map(([name]) => name))).toEqual(new Set(['Volume']));
		expect(sets.at(-1)![1]).toBeLessThan(0.8);
	});

	/** The names over and on the sound's own section, or null when it is not drawn. */
	const own = (container: HTMLElement) => {
		const section = container.querySelector('[data-vm-own]');
		return section && [
			section.getAttribute('data-vm-own'),
			...Array.from(section.querySelectorAll('[role="slider"], button')).map((el) => (el.getAttribute('aria-label') ?? el.textContent ?? '').split(':')[0].trim())
		];
	};

	it("draws the sound's own knobs and switch, and moves them by Live's names", async () => {
		const container = await mount({ 'Sound Type': 3, 'HiHat TR Noise': 0.5 });
		expect(own(container)).toEqual(['HiHat TR', 'Attack', 'Noise', 'Mode']);
		drag(slider(container, 'Noise'), [50, 100], [50, 60]);
		const sets = writes();
		expect(new Set(sets.map(([name]) => name))).toEqual(new Set(['HiHat TR Noise']));
		expect(sets.at(-1)![1]).toBeGreaterThan(0.5);
		const mode = container.querySelector<HTMLElement>('[data-vm-function="voiceMode"] button')!;
		expect(mode.getAttribute('aria-label')).toBe('Mode: I');
		for (const value of [1, 0]) {
			pointer(mode, 'pointerdown', 10, 10);
			pointer(mode, 'pointerup', 10, 10);
			await tick();
			expect(writes()).toEqual([['HiHat TR Type', value]]);
		}
	});

	it('an Off / On of its own is a switch, lit while on', async () => {
		const container = await mount({ 'Sound Type': 3, 'HiHat Model': 1, 'HiHat Digi Lock': 1 });
		const lock = container.querySelector<HTMLElement>('[data-vm-function="voiceMode"] button')!;
		expect([lock.textContent, lock.getAttribute('aria-pressed')]).toEqual(['Lock', 'true']);
		pointer(lock, 'pointerdown', 10, 10);
		pointer(lock, 'pointerup', 10, 10);
		await tick();
		expect(writes()).toEqual([['HiHat Digi Lock', 0]]);
		expect(lock.getAttribute('aria-pressed')).toBe('false');
	});

	it('its own controls follow the sound, and a sound with none draws none', async () => {
		const container = await mount({ 'Kick Model': 1 });
		expect(own(container)).toEqual(['Kick 90x', 'Attack', 'Bend']);
		await tap(container, 'Type');
		expect(own(container)).toEqual(['Snare TR', 'Snap']);
		await tap(container, 'Type');
		expect(own(container)).toBeNull(); // Rim TR
		expect(container.querySelectorAll('.vm-none')).toHaveLength(0);
	});

	it('Model steps the type\'s own chooser and nothing else', async () => {
		const container = await mount({});
		await tap(container, 'Model');
		expect(writes()).toEqual([['Kick Model', 1]]);
		expect(button(container, 'Model').getAttribute('aria-label')).toBe('Model: Kick 90x');
	});

	it('Type hands the pitch over before the sound changes, and Trnsp stays put', async () => {
		const container = await mount({ Transpose: 6, 'Snare Model': 1 });
		await tap(container, 'Type');
		// Snare TR is pitched by Tune: the pitch, then the model, then the type.
		expect(writes()).toEqual([['Tune', 0.625], ['Snare Model', 0], ['Sound Type', 1]]);
		expect(valueOf(container, 'Trnsp')).toBe(6);
		// Snare Modal is pitched by Transpose, which still reads 6.
		await tap(container, 'Model');
		expect(writes()).toEqual([['Transpose', 6], ['Snare Model', 1]]);
		expect(valueOf(container, 'Trnsp')).toBe(6);
	});

	it('a Tune between two steps is still there after nine taps on Type', async () => {
		const container = await mount({ 'Sound Type': 4, Tune: 0.6722 });
		const tunes: number[] = [];
		for (let i = 0; i < 9; i++) {
			await tap(container, 'Type');
			expect(valueOf(container, 'Trnsp')).toBe(8);
			tunes.push(...writes().filter(([name]) => name === 'Tune').map(([, value]) => value as number));
		}
		expect(tunes.length).toBeGreaterThan(0);
		for (const tune of tunes) expect(tune).toBeCloseTo(0.6722, 6);
	});

	it('nine taps on Type come back to the sound it started on', async () => {
		const container = await mount({ 'Kick Model': 1 });
		for (let i = 0; i < 9; i++) await tap(container, 'Type');
		expect(button(container, 'Model').getAttribute('aria-label')).toBe('Model: Kick 90x');
	});

	it('a type a later Live adds shows no sound and its buttons write nothing', async () => {
		const container = await mount({ 'Sound Type': 9 });
		expect(button(container, 'Type').getAttribute('aria-label')).toBe('Type: none');
		await tap(container, 'Type');
		expect(writes()).toEqual([]);
	});
});
