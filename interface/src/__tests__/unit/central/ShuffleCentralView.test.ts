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
	slicePlayed: 5,
	sliceTemperature: 0.4,
	sliceMissing: false,
	sliceOctaves: [false, true, ...Array(14).fill(false)],
	sliceOctaveMissing: false,
	handleSliceOctaveToggle: vi.fn(),
	sliceRatchets: [1, 1, 3, ...Array(13).fill(1)],
	sliceRatchetMissing: false,
	sliceRatchetMax: 4,
	handleSliceRatchetSet: vi.fn(),
	sliceTemperatureMissing: false,
	sliceEnabled: true,
	sliceDevice: undefined as unknown,
	isPlaying: true,
	isLoading: false,
	handleSliceSet: vi.fn(),
	handleSliceLengthChange: vi.fn(),
	handleSliceRateChange: vi.fn(),
	handleSliceTemperatureChange: vi.fn(),
	resetToGhost: vi.fn(),
	onDeviceLoaded: vi.fn(),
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

	it('a tap on the lit cell turns its step off when the finger lifts', async () => {
		const { grid } = mount();
		await fireEvent.pointerDown(grid, at(3, 3));
		await fireEvent.pointerMove(grid, at(3, 3));
		expect(store.handleSliceSet).not.toHaveBeenCalled();
		await fireEvent.pointerUp(grid, at(3, 3));
		expect(store.handleSliceSet.mock.calls).toEqual([[3, -1]]);
	});

	it('a drag that starts on a lit cell draws, even when it comes back', async () => {
		const { grid } = mount();
		await fireEvent.pointerDown(grid, at(3, 3));
		await fireEvent.pointerMove(grid, at(3, 5));
		await fireEvent.pointerMove(grid, at(3, 3));
		await fireEvent.pointerUp(grid, at(3, 3));
		expect(store.handleSliceSet.mock.calls).toEqual([[3, 5], [3, 3]]);
	});

	it('the row under the grid toggles the octave of its step', async () => {
		const { container } = mount();
		const cells = container.querySelectorAll<HTMLElement>('.octaves [data-step-index]');
		expect(cells).toHaveLength(8);
		cells[4].setPointerCapture = vi.fn();
		await fireEvent.pointerDown(cells[4]);
		expect(store.handleSliceOctaveToggle).toHaveBeenCalledExactlyOnceWith(4);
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
		await fireEvent.pointerDown(grid, at(0, 2));
		await fireEvent.pointerDown(grid, { ...at(7, 7), pointerId: 2 });
		await fireEvent.pointerMove(grid, at(1, 2));
		expect(store.handleSliceSet.mock.calls).toEqual([[0, 2], [7, 7], [1, 2]]);
	});

	it('brightens the slice that sounds, not the one drawn, while Temperature moves it', () => {
		const { container } = mount();
		const lit = [...container.querySelectorAll<HTMLElement>('.slot.sounding')];
		expect(lit.map((el) => [el.dataset.step, el.dataset.slice])).toEqual([['2', '5']]);
	});

	it('forgets the last load when the track has no Permute, so the next one takes the drawing', () => {
		mount();
		expect(store.resetToGhost).toHaveBeenCalled();
	});

	it('says so in place of the grid when the Permute is too old to shuffle', () => {
		store.sliceMissing = true;
		const { container } = render(ShuffleCentralView);
		expect(container.querySelector('.grid')).toBeNull();
		expect(container.textContent).toContain('older one');
		store.sliceMissing = false;
	});

	describe('the ratchet row', () => {
		function row(container: HTMLElement) {
			const el = container.querySelector<HTMLElement>('.ratchets')!;
			el.getBoundingClientRect = () =>
				({ left: 0, top: 0, right: 800, bottom: 40, width: 800, height: 40, x: 0, y: 0, toJSON: () => '' }) as DOMRect;
			return el;
		}

		it('sits above the grid and draws each step\'s repeats', () => {
			const { container } = mount();
			const el = row(container);
			expect(el.compareDocumentPosition(container.querySelector('.grid')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
			const cells = [...el.querySelectorAll<HTMLElement>('.ratchet')];
			expect(cells).toHaveLength(8);
			expect(cells.map((c) => c.querySelectorAll('.hit').length)).toEqual([1, 1, 3, 1, 1, 1, 1, 1]);
			expect(cells[2].classList.contains('on')).toBe(true);
		});

		it('a drag up adds repeats to the step under the finger, a drag down takes them away', async () => {
			const { container } = mount();
			const el = row(container);
			await fireEvent.pointerDown(el, { pointerId: 2, clientX: 250, clientY: 20 });
			await fireEvent.pointerMove(el, { pointerId: 2, clientX: 250, clientY: -30 });
			expect(store.handleSliceRatchetSet).toHaveBeenLastCalledWith(2, 5);
			await fireEvent.pointerMove(el, { pointerId: 2, clientX: 400, clientY: 80 });
			expect(store.handleSliceRatchetSet).toHaveBeenLastCalledWith(2, 1);
			await fireEvent.pointerUp(el, { pointerId: 2 });
			await fireEvent.pointerMove(el, { pointerId: 2, clientX: 250, clientY: -100 });
			expect(store.handleSliceRatchetSet).toHaveBeenCalledTimes(2);
		});

		it('never touches the slice grid', async () => {
			const { container } = mount();
			const el = row(container);
			await fireEvent.pointerDown(el, { pointerId: 3, clientX: 50, clientY: 20 });
			await fireEvent.pointerMove(el, { pointerId: 3, clientX: 50, clientY: -40 });
			expect(store.handleSliceSet).not.toHaveBeenCalled();
		});
	});
});
