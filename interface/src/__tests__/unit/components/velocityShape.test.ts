import { describe, expect, it } from 'vitest';
import {
	averageVelocity,
	evenedVelocities,
	leveledVelocities
} from '$lib/components/v6/central/views/clipEditor/velocityShape';

const set = [
	{ noteId: 1, pitch: 36, velocity: 40 },
	{ noteId: 2, pitch: 36, velocity: 80 },
	{ noteId: 3, pitch: 36, velocity: 120 }
];
// A kit: kicks loud, hats soft.
const kit = [
	{ noteId: 1, pitch: 36, velocity: 100 },
	{ noteId: 2, pitch: 36, velocity: 120 },
	{ noteId: 3, pitch: 42, velocity: 20 },
	{ noteId: 4, pitch: 42, velocity: 60 }
];
const vels = (ms: { velocity: number }[]) => ms.map((m) => m.velocity);

describe('Even', () => {
	it('leaves the notes alone at rest', () => {
		expect(vels(evenedVelocities(set, 0))).toEqual([40, 80, 120]);
	});
	it('draws every note to the average at the top of the sweep', () => {
		expect(averageVelocity(set)).toBe(80);
		expect(vels(evenedVelocities(set, 1))).toEqual([80, 80, 80]);
	});
	it('goes halfway at half a sweep', () => {
		expect(vels(evenedVelocities(set, 0.5))).toEqual([60, 80, 100]);
	});
	it('spreads them apart going down, held to 1..127', () => {
		expect(vels(evenedVelocities(set, -1))).toEqual([1, 80, 127]);
		expect(vels(evenedVelocities(set, -0.25))).toEqual([30, 80, 127]);
	});
	it('keeps each note its id', () => {
		expect(evenedVelocities(set, 1).map((m) => m.noteId)).toEqual([1, 2, 3]);
	});
});

describe('Even, per pitch (a Drum Rack)', () => {
	it('draws each pad toward its own average, never the kit\'s', () => {
		expect(vels(evenedVelocities(kit, 1, true))).toEqual([110, 110, 40, 40]);
		expect(vels(evenedVelocities(kit, 0.5, true))).toEqual([105, 115, 30, 50]);
	});
	it('spreads each pad about its own average', () => {
		expect(vels(evenedVelocities(kit, -0.5, true))).toEqual([95, 125, 10, 70]);
	});
	it('without it, every note goes to the one average', () => {
		expect(vels(evenedVelocities(kit, 1))).toEqual([75, 75, 75, 75]);
	});
	it('keeps each note its id and pitch', () => {
		expect(evenedVelocities(kit, 1, true).map((m) => [m.noteId, m.pitch])).toEqual([
			[1, 36],
			[2, 36],
			[3, 42],
			[4, 42]
		]);
	});
});

describe('Level', () => {
	it('moves every note by the same steps', () => {
		expect(vels(leveledVelocities(set, 5))).toEqual([45, 85, 125]);
		expect(vels(leveledVelocities(set, -30))).toEqual([10, 50, 90]);
	});
	it('holds them to 1..127', () => {
		expect(vels(leveledVelocities(set, 20))).toEqual([60, 100, 127]);
		expect(vels(leveledVelocities(set, -60))).toEqual([1, 20, 60]);
	});
});
