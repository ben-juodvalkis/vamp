/** A rack's switch macros (ADR-590): buttons in their knobs' places. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('$lib/api/simpleClient', () => ({ send: vi.fn() }));
vi.mock('$lib/utils/logger', () => ({
	logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

import { render, cleanup, waitFor } from '@testing-library/svelte';
import { SvelteMap } from 'svelte/reactivity';
import { replaceTree, applyPropertyValue, _resetForTests, type DeviceRecord, type ParamRecord } from '$lib/stores/v3/normalized.svelte';
import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
import RackMacroPanel from '$lib/components/v6/central/RackMacroPanel.svelte';
import RackFace from '$lib/components/v6/device-panel/chain/RackFace.svelte';
import { liveMacroSlots } from '$lib/utils/macroLayoutUtils';
import { macroSwitchState, parseMacroSwitches } from '$lib/utils/macroSwitches';
import { send } from '$lib/api/simpleClient';

const RACK = 'tracks/0/devices/0';
const NAMES = ['Device On', 'Reverb On', 'Attack'];
const ROW = JSON.stringify({ 1: ['Off', 'On'] });

function press(el: Element) {
	el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5 }));
	el.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 5, clientY: 5 }));
}

beforeEach(() => {
	HTMLElement.prototype.setPointerCapture = vi.fn();
	HTMLElement.prototype.releasePointerCapture = vi.fn();
	vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ files: [] }) })));
	_resetForTests();
	vi.mocked(send).mockClear();
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe('macroSwitches', () => {
	it("steps where Live's button does, and lights a turned-round mapping at its On end", () => {
		expect(macroSwitchState(['Off', 'On'], 63)).toEqual({ label: 'Off', on: false, next: 127 });
		expect(macroSwitchState(['Off', 'On'], 63.5)).toEqual({ label: 'On', on: true, next: 0 });
		expect(macroSwitchState(['On', 'Off'], 0)).toEqual({ label: 'On', on: true, next: 127 });
		expect(macroSwitchState(['12 dB', '24 dB'], 127)).toMatchObject({ label: '24 dB', on: true });
	});
	it('reads nothing from a missing or broken row', () => {
		for (const raw of [undefined, '', 'null', '{"1":"On"}']) expect(parseMacroSwitches(raw).size).toBe(0);
	});
});

describe('RackMacroPanel with a switch macro', () => {
	it('is a knob until the row says otherwise, then a button a tap turns on', async () => {
		const params = new SvelteMap<string, ParamRecord>();
		NAMES.forEach((n, i) => {
			const paramPath = `${RACK}/params/${i}`;
			params.set(paramPath, { paramPath, name: n, displayName: n, min: 0, max: i ? 127 : 1, value: 0, unit: '' });
		});
		const device: DeviceRecord = { devicePath: RACK, name: 'Rack', className: 'AudioEffectGroupDevice', params, properties: new SvelteMap() };
		replaceTree(1, [{
			trackPath: 'tracks/0', name: 'Keys', color: 0xfff034, mute: false, solo: false, arm: false,
			hasMidiInput: true, hasAudioInput: false, hasArrangementClips: false,
			isFoldable: false, foldState: false, groupTrackIndex: -1, role: '',
			devices: new SvelteMap([[RACK, device]]), slots: new SvelteMap()
		}]);
		selectedTrackStore.handleTrackSelected(0);
		const c = render(RackMacroPanel, { rack: device }).container;
		expect(c.querySelector('.macro-switch')).toBeNull();
		applyPropertyValue(RACK, 'macro_switches', ROW);
		await waitFor(() => expect(c.querySelectorAll('.macro-switch')).toHaveLength(1));
		const b = c.querySelector('[data-macro-index="1"] .macro-switch')!;
		expect(b.textContent).toContain('Reverb On');
		expect(b.getAttribute('aria-pressed')).toBe('false');
		press(b);
		await waitFor(() => expect(JSON.stringify(vi.mocked(send).mock.calls)).toContain(`"${RACK}/params/1",127`));
		await waitFor(() => expect(b.getAttribute('aria-pressed')).toBe('true'));
	});
});

describe('RackFace with a switch macro', () => {
	it('is a button in the chain cell too', () => {
		const onChange = vi.fn();
		const c = render(RackFace, {
			grid: liveMacroSlots(NAMES, 2), switches: parseMacroSwitches(ROW), valueOf: (i: number) => (i === 1 ? 127 : 0),
			color: { primary: '#888', secondary: '#888', tertiary: '#888' } as never, onChange
		}).container;
		const b = c.querySelector('.macro-switch')!;
		expect(b.getAttribute('aria-pressed')).toBe('true');
		press(b);
		expect(onChange).toHaveBeenCalledWith(1, 0);
	});
});
