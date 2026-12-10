import { describe, expect, it } from 'vitest';
import {
	averageVelocity,
	evenedVelocities,
	leveledVelocities
} from '$lib/components/v6/central/views/clipEditor/velocityShape';

const set = [
	{ noteId: 1, velocity: 40 },
	{ noteId: 2, velocity: 80 },
	{ noteId: 3, velocity: 120 }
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
