/**
 * A Recent sample whose recording Live moved into the saved project loads
 * from there; one that is gone loads nothing — no empty Simpler on a new
 * track — and says so (2026-12-02).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const loadCaptureIntoSimpler = vi.fn();
const show = vi.fn();

vi.mock('$lib/services/clipOperations', () => ({
	loadCaptureIntoSimpler: (...a: unknown[]) => loadCaptureIntoSimpler(...a)
}));
vi.mock('$lib/stores/v6/v3ErrorBannerStore.svelte', () => ({
	v3ErrorBannerStore: { show: (...a: unknown[]) => show(...a) }
}));
vi.mock('$lib/utils/logger', () => ({
	logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

import {
	loadPresetWithVariant,
	locateRecentSample
} from '$lib/components/v6/browser/utils/presetLoader';
import { recentInstrumentsStore } from '$lib/stores/v6/recentInstrumentsStore.svelte';
import type { Preset } from '$lib/services/adapters';

const TEMP = '/Rec/x Temp Project/Samples/Recorded/take.aif';
const SAVED = '/Drive/Set Project/Samples/Recorded/take.aif';

function answer(status: number, body: unknown) {
	return vi.fn(async () => new Response(JSON.stringify(body), { status }));
}

function recentPreset(): Preset {
	return recentInstrumentsStore.getAsPresets()[0];
}

describe('Recent samples follow a saved recording', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		recentInstrumentsStore.clear();
		recentInstrumentsStore.addSample('take', TEMP, 'convert');
		loadCaptureIntoSimpler.mockResolvedValue(undefined);
	});
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('loads the saved copy and repoints the entry', async () => {
		vi.stubGlobal('fetch', answer(200, { ok: true, path: SAVED, moved: true }));
		await loadPresetWithVariant(recentPreset());
		expect(loadCaptureIntoSimpler).toHaveBeenCalledWith(SAVED);
		expect(recentInstrumentsStore.getAsPresets().map((p) => p.filePath)).toEqual([SAVED]);
	});

	it('loads nothing for a recording that is gone, drops it and says so', async () => {
		vi.stubGlobal('fetch', answer(404, { ok: false }));
		await loadPresetWithVariant(recentPreset());
		expect(loadCaptureIntoSimpler).not.toHaveBeenCalled();
		expect(recentInstrumentsStore.hasItems).toBe(false);
		expect(show).toHaveBeenCalledWith('sample-missing', TEMP, expect.any(String));
	});

	it('loads the recorded path when the server cannot answer', async () => {
		expect(
			await locateRecentSample(TEMP, vi.fn(async () => {
				throw new Error('offline');
			}) as unknown as typeof fetch)
		).toBe(TEMP);
		expect(await locateRecentSample(TEMP, answer(500, {}) as unknown as typeof fetch)).toBe(TEMP);
	});
});
