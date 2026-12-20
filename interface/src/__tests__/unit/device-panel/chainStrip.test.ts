import { describe, expect, it } from 'vitest';
import { stripChips, stripDropIndex } from '$lib/components/v6/device-panel/chainStrip';
import { effectTypeOf } from '$lib/services/effectView.svelte';
import { DEVICE_PRESETS } from '$lib/config/devicePresets';
import { dropSlot } from '$lib/components/v6/device-panel/stripDrop.svelte';

const chain = (...devices: { name: string; className: string }[]) => devices.map((d, i) => ({ ...d, devicePath: `tracks/0/devices/${i}` }));
const of = (type: string) => ({ name: DEVICE_PRESETS[type].defaultName, className: DEVICE_PRESETS[type].expectedClassName });
const synth = { name: 'Drift', className: 'Drift' };

describe('the chain strip (ADR-574)', () => {
	it('lists every device, the instrument included, in chain order', () => {
		const chips = stripChips(chain(synth, of('filter'), of('echo')), 'tracks/0/devices/0', effectTypeOf);
		expect(chips.map((c) => c.instrument)).toEqual([true, false, false]);
		expect(chips[0].label).toBe('Drift');
		expect(chips.map((c) => c.path)).toEqual(['tracks/0/devices/0', 'tracks/0/devices/1', 'tracks/0/devices/2']);
	});

	it('numbers the copies of an effect, keyed apart', () => {
		const chips = stripChips(chain(of('filter'), of('echo'), of('filter')), null, effectTypeOf);
		expect(chips[0].label).toMatch(/ 1$/);
		expect(chips[2].label).toMatch(/ 2$/);
		expect(chips[0].key).not.toBe(chips[2].key);
		expect(chips[0].sig).toBe(chips[2].sig);
	});
});

describe('where a dragged chip lands', () => {
	// Four chips 100px apart.
	const centres = [50, 150, 250, 350];

	it('goes to the place under the finger', () => {
		expect(stripDropIndex(centres, 0, 270, null)).toBe(2);
		expect(stripDropIndex(centres, 3, 10, null)).toBe(0);
		expect(stripDropIndex(centres, 1, 160, null)).toBe(1);
	});

	it('never crosses the instrument', () => {
		// The instrument at 1: an audio effect after it stays after it.
		expect(stripDropIndex(centres, 3, 0, 1)).toBe(2);
		expect(stripDropIndex(centres, 0, 400, 1)).toBe(0);
	});

	it('does not move the instrument', () => {
		expect(stripDropIndex(centres, 1, 400, 1)).toBeNull();
	});
});

describe('where a palette chip carried onto the strip goes', () => {
	const centres = [50, 150, 250, 350];

	it('goes before the first chip past the finger, or at the end', () => {
		expect(dropSlot(centres, 120, null, false)).toBe(1);
		expect(dropSlot(centres, 400, null, false)).toBe(4);
	});

	it('keeps to its side of the instrument', () => {
		// The instrument at slot 1: an audio effect after it, a MIDI effect before.
		expect(dropSlot(centres, 0, 1, false)).toBe(2);
		expect(dropSlot(centres, 400, 1, true)).toBe(1);
	});
});
