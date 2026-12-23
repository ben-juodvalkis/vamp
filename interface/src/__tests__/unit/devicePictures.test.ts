import { describe, expect, it } from 'vitest';
import { pictureStrokes, type PictureKind, arpRun } from '$lib/components/v6/browser/devicePictures';

describe('device pictures follow their control', () => {
	it("Echo's rings multiply with feedback and spread with time", () => {
		expect(pictureStrokes('rings', 0.5, 1).length).toBeGreaterThan(pictureStrokes('rings', 0.5, 0).length);
		const radius = (x: number) => Number(/A([\d.]+)/.exec(pictureStrokes('rings', x, 0.5).at(-2)!.d)![1]);
		expect(radius(1)).toBeGreaterThan(radius(0));
	});

	it('Beat Repeat repeats more, Note Chance lets more through, the likelier they are', () => {
		expect(pictureStrokes('repeat', 1).length).toBeGreaterThan(pictureStrokes('repeat', 0).length);
		const through = (x: number) => pictureStrokes('chance', x).filter((s) => s.o > 0.5).length;
		expect(through(1)).toBeGreaterThan(through(0));
		expect(through(1)).toBeLessThan(12);
		expect(through(0)).toBeGreaterThan(0);
	});

	it("Echo's rings are the top half, standing on the bottom edge", () => {
		const arcs = pictureStrokes('rings', 0.5, 0.5).filter((s) => s.d.includes('A'));
		expect(arcs.every((s) => /^M[\d.]+,100A.* 0 0 1 [\d.]+,100$/.test(s.d))).toBe(true);
	});

	it("Velocity is a bar graph: one baseline, uneven tops even at no randomness, more uneven with it", () => {
		const bars = (x: number) => pictureStrokes('velocity', x).map((s) => s.d.match(/^M([\d.]+),([\d.]+)h[\d.]+v([\d.]+)/)!.slice(2).map(Number));
		const bottoms = (x: number) => bars(x).map(([top, h]) => Math.round((top + h) * 10) / 10);
		const spread = (x: number) => Math.max(...bars(x).map(([, h]) => h)) - Math.min(...bars(x).map(([, h]) => h));
		expect(new Set(bottoms(0)).size).toBe(1);
		expect(new Set(bottoms(1)).size).toBe(1);
		expect(spread(0)).toBeGreaterThan(10);
		expect(spread(1)).toBeGreaterThan(spread(0));
	});

	it('Tremolo draws the LFO shape its view shows, one cycle at the slowest rate and more as it speeds up', () => {
		const line = (variant: number, x = 0) => pictureStrokes('tremolo', x, 1, variant)[1].d;
		// One cycle at the left edge (X is the rate): saw down, then square.
		expect(line(0)).toMatch(/^M0,[\d.]+V[\d.]+L100,[\d.]+$/);
		expect(line(1)).toMatch(/^M0,[\d.]+V[\d.]+H50V[\d.]+H100$/);
		expect(new Set([0, 1, 2, 3].map((v) => line(v))).size).toBe(4);
		// Six at the right edge: twelve level changes on the square.
		expect(line(1, 1).match(/V/g)).toHaveLength(12);
	});

	it('Tremolo is as tall as its depth from the middle, and upside down below it (Invert)', () => {
		const square = (y: number) => pictureStrokes('tremolo', 0, y, 1)[1].d;
		const firstLevel = (d: string) => Number(/V([\d.]+)/.exec(d)![1]);
		expect(firstLevel(square(1))).toBeLessThan(50);
		expect(firstLevel(square(0))).toBeGreaterThan(50);
		expect(firstLevel(square(1)) + firstLevel(square(0))).toBeCloseTo(100, 5);
	});

	it("Saturator's tube glows brighter the harder it is driven", () => {
		const glow = (x: number) => pictureStrokes('tube', x).find((s) => s.fill)!.o;
		expect(glow(1)).toBeGreaterThan(glow(0.5));
		expect(glow(0.5)).toBeGreaterThan(glow(0));
	});

	it('every kind draws, at every corner, and holds still for the same values', () => {
		const kinds: PictureKind[] = ['rings', 'waves', 'tremolo', 'drum', 'gate', 'comb', 'notches', 'stairs', 'shaper', 'tube', 'stompbox', 'eqcurve', 'wheels', 'tail', 'stack', 'compress', 'ratio', 'repeat', 'scatter', 'smear', 'glitch', 'octaves', 'reverse', 'ringmod', 'chance', 'velocity', 'arp', 'chord'];
		for (const k of kinds)
			for (const [x, y] of [[0, 0], [1, 1], [0.5, 0.5]]) {
				const strokes = pictureStrokes(k, x, y);
				expect(strokes.length, k).toBeGreaterThan(0);
				expect(strokes.every((s) => !s.d.includes('NaN')), k).toBe(true);
				expect(pictureStrokes(k, x, y)).toEqual(strokes);
			}
	});
});

/** The Arpeggiator's chain picture draws its Style's run (2026-11-17). */
describe('arpRun', () => {
	const notes = (style: number, n: number, steps = 0) => arpRun(style, n, steps).map((step) => step.map((h) => Math.round(h * 3)));

	it('plays Up, Down and Pinky Up in Live order over a four-note chord', () => {
		expect(notes(0, 4)).toEqual([[0], [1], [2], [3]]);
		expect(notes(1, 4)).toEqual([[3], [2], [1], [0]]);
		expect(notes(9, 6)).toEqual([[0], [3], [1], [3], [2], [3]]);
	});

	it('sounds the whole chord on each step for Chord Trigger', () => {
		expect(notes(14, 2)).toEqual([[0, 1, 2, 3], [0, 1, 2, 3]]);
	});

	it('climbs an octave a pass with Steps', () => {
		const run = arpRun(0, 8, 1).map(([h]) => h);
		expect(run[4]).toBeGreaterThan(run[3]);
		expect(run[7]).toBe(1);
	});

	it('repeats its first four for Random Once', () => {
		const run = arpRun(17, 8, 0);
		expect(run.slice(4)).toEqual(run.slice(0, 4));
	});
});
