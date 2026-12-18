/**
 * The Shuffle view (ADR-567): a finger on the grid sets which slice a step
 * plays, a drag draws the order, and the grid shows what the store holds.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent } from '@testing-library/svelte';

const store = vi.hoisted(() => ({
	sliceSteps: [0, 1, 2, 3, 3, 3, 1, 0, 8, 9, 10, 11, 12, 13, 14, 15],
	sliceLength: 8,
	sliceRate: 6,
	sliceCurrentStep: 2,
	sliceEnabled: true,
	sliceDevice: undefined,
	isPlaying: true,
	isLoading: false,
	handleSliceSet: vi.fn(),
	handleSliceLengthChange: vi.fn(),
	handleSliceRateChange: vi.fn(),
	resetSlices: vi.fn(),
	diceSlices: vi.fn()
}));
vi.mock('$lib/stores/v6/sequencerStore.svelte', async (orig) => ({
	...(await orig<typeof import('$lib/stores/v6/sequencerStore.svelte')>()),
	sequencerStore: store
}));

import ShuffleCentralView from '$lib/components/v6/central/views/ShuffleCentralView.svelte';

/** An 800 x 800 grid of eight: 100 px a cell, slice 1 at the bottom. */
function mount() {
	const { container } = render(ShuffleCentralView);
	const grid = container.querySelector<HTMLElement>('.grid')!;
	grid.getBoundingClientRect = () =>
		({ left: 0, top: 0, right: 800, bottom: 800, width: 800, height: 800, x: 0, y: 0, toJSON: () => '' }) as DOMRect;
	return { container, grid };
}
const at = (col: number, slice: number) => ({ pointerId: 1, clientX: col * 100 + 50, clientY: 750 - slice * 100 });

describe('ShuffleCentralView', () => {
	beforeEach(() => vi.clearAllMocks());

	it('lights one slice a step and the step that is playing', () => {
		const { container } = mount();
		const on = [...container.querySelectorAll<HTMLElement>('.slot.on')];
		const order = on.map((el) => [Number(el.dataset.step), Number(el.dataset.slice)]).sort((a, b) => a[0] - b[0]);
		expect(order).toEqual([[0, 0], [1, 1], [2, 2], [3, 3], [4, 3], [5, 3], [6, 1], [7, 0]]);
		expect(new Set([...container.querySelectorAll<HTMLElement>('.slot.now')].map((el) => el.dataset.step))).toEqual(new Set(['2']));
	});

	it('a tap sets the step under the finger', async () => {
		const { grid } = mount();
		await fireEvent.pointerDown(grid, at(5, 6));
		expect(store.handleSliceSet.mock.calls).toEqual([[5, 6]]);
	});

	it('a drag fills every step it crossed, however far apart the moves', async () => {
		const { grid } = mount();
		await fireEvent.pointerDown(grid, at(0, 7));
		await fireEvent.pointerMove(grid, at(4, 3));
		await fireEvent.pointerUp(grid, at(4, 3));
		await fireEvent.pointerMove(grid, at(7, 0));
		expect(store.handleSliceSet.mock.calls).toEqual([[0, 7], [1, 6], [2, 5], [3, 4], [4, 3]]);
	});

	it('two fingers paint apart', async () => {
		const { grid } = mount();
		await fireEvent.pointerDown(grid, at(0, 0));
		await fireEvent.pointerDown(grid, { ...at(7, 7), pointerId: 2 });
		await fireEvent.pointerMove(grid, at(1, 0));
		expect(store.handleSliceSet.mock.calls).toEqual([[0, 0], [7, 7], [1, 0]]);
	});
});
