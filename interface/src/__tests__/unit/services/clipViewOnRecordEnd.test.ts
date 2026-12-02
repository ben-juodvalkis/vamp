/**
 * The clip view opens when a recording on the selected track finishes —
 * not when it starts, and not for a take on another track (2026-12-01).
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('$lib/utils/logger', () => ({
	logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));
// `browser` is false under vitest; the coordinator does nothing without it.
vi.mock('$app/environment', () => ({ browser: true, dev: true, building: false, version: 'test' }));

const focusCalls: string[] = [];
vi.mock('$lib/services/clipCommands', () => ({
	sendClipFocus: (slotPath: string) => focusCalls.push(slotPath)
}));

import { tick } from 'svelte';
import {
	clipDisplayCoordinator,
	finishedRecordingSlot
} from '$lib/services/clipDisplayCoordinator.svelte';
import { centralDisplayStore } from '$lib/stores/v6/centralDisplayStore.svelte';
import { handleTrackSelectionUpdate } from '$lib/stores/session.svelte';
import {
	applyPlayingSlot,
	applyPlayhead,
	__resetPlayingClipsStoreForTests
} from '$lib/stores/v6/playingClipsStore.svelte';

const watch = (trackPath: string, status: number, slotIdx: number) => ({ trackPath, status, slotIdx });

describe('finishedRecordingSlot', () => {
	it('names the slot when recording gives way to playing or stopped', () => {
		expect(finishedRecordingSlot(watch('tracks/1', 2, 3), watch('tracks/1', 1, 3))).toBe(3);
		expect(finishedRecordingSlot(watch('tracks/1', 2, 3), watch('tracks/1', 0, -1))).toBe(3);
	});

	it('says nothing when recording starts or carries on', () => {
		expect(finishedRecordingSlot(watch('tracks/1', 0, -1), watch('tracks/1', 2, 3))).toBeNull();
		expect(finishedRecordingSlot(watch('tracks/1', 1, 3), watch('tracks/1', 2, 3))).toBeNull();
		expect(finishedRecordingSlot(watch('tracks/1', 2, 3), watch('tracks/1', 2, 3))).toBeNull();
		expect(finishedRecordingSlot(null, watch('tracks/1', 1, 3))).toBeNull();
	});

	it('says nothing across a selection change', () => {
		expect(finishedRecordingSlot(watch('tracks/1', 2, 3), watch('tracks/2', 1, 0))).toBeNull();
	});
});

function slot(trackPath: string, slotIdx: number, status: number) {
	applyPlayingSlot({
		trackPath,
		slotIdx,
		isAudioClip: true,
		filePath: '/x.wav',
		lengthBeats: 4,
		loopStartBeats: 0,
		loopEndBeats: 4,
		looping: true,
		status
	});
}

describe('clipDisplayCoordinator — clip view on record end', () => {
	beforeEach(async () => {
		__resetPlayingClipsStoreForTests();
		focusCalls.length = 0;
		handleTrackSelectionUpdate(1);
		centralDisplayStore.setView('system');
		clipDisplayCoordinator.initialize();
		await tick();
	});

	afterEach(() => {
		clipDisplayCoordinator.destroy();
	});

	it('opens the clip view on the take when its recording ends', async () => {
		slot('tracks/1', 2, 2);
		await tick();
		expect(centralDisplayStore.view.type).toBe('system');

		applyPlayhead({ trackPath: 'tracks/1', slotIdx: 2, positionBeats: 0, status: 1 });
		await tick();

		expect(centralDisplayStore.view.type).toBe('clip');
		expect(centralDisplayStore.view.data).toEqual({ clipIndices: { track: 1, scene: 2 } });
		await vi.waitFor(() => expect(focusCalls).toEqual(['tracks/1/slots/2']));
	});

	it('leaves the view alone when a recording starts', async () => {
		slot('tracks/1', 2, 1);
		await tick();
		applyPlayhead({ trackPath: 'tracks/1', slotIdx: 2, positionBeats: 0, status: 2 });
		await tick();

		expect(centralDisplayStore.view.type).toBe('system');
		expect(focusCalls).toEqual([]);
	});

	it('ignores a take that ends on another track', async () => {
		slot('tracks/3', 0, 2);
		await tick();
		applyPlayhead({ trackPath: 'tracks/3', slotIdx: 0, positionBeats: 0, status: 1 });
		await tick();

		expect(centralDisplayStore.view.type).toBe('system');
		expect(focusCalls).toEqual([]);
	});
});
