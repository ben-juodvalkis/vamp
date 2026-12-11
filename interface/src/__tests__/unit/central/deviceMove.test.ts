import { describe, expect, it } from 'vitest';
import { moveTarget, moveZone } from '$lib/components/v6/central/deviceMove';

const dev = (i: number, className: string, name = className) => ({ devicePath: `tracks/0/devices/${i}`, className, name });
const isInstrument = (c: string) => c === 'InstrumentVector';
// Arp, Drift, Echo, Reverb, Chorus
const chain = [dev(0, 'MidiArpeggiator'), dev(1, 'InstrumentVector'), dev(2, 'Echo'), dev(3, 'Reverb'), dev(4, 'Chorus2')];

describe('central view move arrows (ADR-564)', () => {
	const zone = (i: number) => moveZone(chain, `tracks/0/devices/${i}`, isInstrument);

	it('steps one place each way among the audio effects', () => {
		expect(moveTarget(zone(3), 'tracks/0/devices/3', -1, false)).toBe(2);
		expect(moveTarget(zone(3), 'tracks/0/devices/3', 1, false)).toBe(4);
	});

	it('never crosses the instrument', () => {
		expect(moveTarget(zone(2), 'tracks/0/devices/2', -1, false)).toBeNull();
		expect(moveTarget(zone(0), 'tracks/0/devices/0', 1, false)).toBeNull();
		expect(zone(1)).toEqual([]);
	});

	it('goes all the way on a hold', () => {
		expect(moveTarget(zone(2), 'tracks/0/devices/2', 1, true)).toBe(4);
		expect(moveTarget(zone(4), 'tracks/0/devices/4', -1, true)).toBe(2);
		expect(moveTarget(zone(4), 'tracks/0/devices/4', 1, true)).toBeNull();
	});
});
