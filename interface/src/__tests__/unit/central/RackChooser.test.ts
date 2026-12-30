/**
 * A rack's chooser in its macro panel (ADR-589): buttons in its macro's
 * place, from the preset file or from the chain names Live gives.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('$lib/api/simpleClient', () => ({ send: vi.fn() }));
vi.mock('$lib/utils/logger', () => ({
	logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

import { render, cleanup, waitFor } from '@testing-library/svelte';
import { SvelteMap } from 'svelte/reactivity';
import { replaceTree, applyPropertyValue, _resetForTests, type DeviceRecord, type ParamRecord, type TrackRecord } from '$lib/stores/v3/normalized.svelte';
import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
import RackMacroPanel from '$lib/components/v6/central/RackMacroPanel.svelte';
import { send } from '$lib/api/simpleClient';

const RACK = 'tracks/0/devices/0';

function rack(name: string, macro1: string): DeviceRecord {
	const params = new SvelteMap<string, ParamRecord>();
	['Device On', macro1, 'Attack', 'Release', 'Macro 4'].forEach((n, i) => {
		const paramPath = `${RACK}/params/${i}`;
		params.set(paramPath, { paramPath, name: n, displayName: n, min: 0, max: i ? 127 : 1, value: 0, unit: '' });
	});
	return { devicePath: RACK, name, className: 'InstrumentGroupDevice', params, properties: new SvelteMap() };
}

const chain = (name: string, min: number, max: number) => ({ name, min, max, fadeMin: min, fadeMax: max });
const FILE = { macro: 1, macroName: 'Style', min: 0, max: 127, chains: [chain('Long', 0, 63), chain('Short', 64, 127)] };

function show(device: DeviceRecord, files: unknown[]) {
	vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ files }) })));
	const track: TrackRecord = {
		trackPath: 'tracks/0', name: 'Keys', color: 0xfff034, mute: false, solo: false, arm: false,
		hasMidiInput: true, hasAudioInput: false, hasArrangementClips: false,
		isFoldable: false, foldState: false, groupTrackIndex: -1, role: '',
		devices: new SvelteMap([[RACK, device]]), slots: new SvelteMap()
	};
	replaceTree(1, [track]);
	selectedTrackStore.handleTrackSelected(0);
	return render(RackMacroPanel, { rack: device }).container;
}
const buttons = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('.choice'));
const macros = (c: HTMLElement) => Array.from(c.querySelectorAll('.macro-slot')).map((e) => Number(e.getAttribute('data-macro-index')));

beforeEach(() => {
	HTMLElement.prototype.setPointerCapture = vi.fn();
	HTMLElement.prototype.releasePointerCapture = vi.fn();
	_resetForTests();
	vi.mocked(send).mockClear();
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe('RackMacroPanel with a pad (ADR-591)', () => {
	it('is one pad for two macros, in an Audio Effect Rack too, until one of them is a switch', async () => {
		const c = show({ ...rack('Grit', 'Drive'), className: 'AudioEffectGroupDevice' }, []);
		const pads = () => Array.from(c.querySelectorAll('.macro-pad')).map((e) => e.getAttribute('data-pad-macros'));
		await waitFor(() => expect(pads()).toEqual(['2,3']));
		expect(macros(c)).toEqual([1]);
		applyPropertyValue(RACK, 'macro_switches', JSON.stringify({ 3: ['Off', 'On'] }));
		await waitFor(() => expect(pads()).toEqual([]));
		expect(c.querySelectorAll('.macro-switch')).toHaveLength(1);
	});
});

describe('RackMacroPanel with a chooser', () => {
	it("draws the file's chains as buttons in their macro's place, and a tap writes the macro", async () => {
		const c = show(rack('Koto', 'Style'), [FILE]);
		await waitFor(() => expect(buttons(c).map((b) => b.textContent)).toEqual(['Long', 'Short']));
		expect(buttons(c).map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
		expect(macros(c)).toEqual([]);
		expect(c.querySelector('.macro-pad')?.getAttribute('data-pad-macros')).toBe('2,3');
		buttons(c)[1].dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5 }));
		buttons(c)[1].dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 5, clientY: 5 }));
		await waitFor(() => expect(JSON.stringify(vi.mocked(send).mock.calls)).toContain(`"${RACK}/params/1",96`));
		await waitFor(() => expect(buttons(c)[1].getAttribute('aria-pressed')).toBe('true'));
	});

	it("follows a chain renamed in Live, and works from Live's names when no file is found", async () => {
		const c = show(rack('Renamed', 'Articulation'), []);
		await waitFor(() => expect(macros(c)).toEqual([1]));
		expect(buttons(c)).toHaveLength(0);
		applyPropertyValue(RACK, 'chain_names', JSON.stringify(['Arco', 'Pizz']));
		await waitFor(() => expect(buttons(c).map((b) => b.textContent)).toEqual(['Arco', 'Pizz']));
	});
});
