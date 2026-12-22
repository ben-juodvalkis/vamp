/** `use:press`'s hold timer against a clock that says it fired early. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/svelte';
import { press } from '$lib/actions';

let now = 0;
beforeEach(() => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	vi.spyOn(performance, 'now').mockImplementation(() => now);
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

it('holds when the timer fires a fraction before its time, and does not lift as a tap', async () => {
	const node = document.createElement('button');
	const onHold = vi.fn();
	const onPress = vi.fn();
	press(node, { holdMs: 500, onHold, onPress });

	now = 100;
	await fireEvent.pointerDown(node, { pointerId: 1, pointerType: 'touch' });
	now = 599.3;
	vi.advanceTimersByTime(500);
	expect(onHold).toHaveBeenCalledTimes(1);
	await fireEvent.pointerUp(window, { pointerId: 1, pointerType: 'touch' });
	expect(onPress).not.toHaveBeenCalled();
});
