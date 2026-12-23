/** The sidebar's audio buttons (ADR-578, ADR-579): the track, its input and its effect. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const live = vi.hoisted(() => ({ selected: 'tracks/2', empty: [] as number[], tracks: new Map<string, { name: string }>() }));
vi.mock('$lib/services/trackPreparation', () => ({ prepareForPreset: vi.fn(), NEW_TRACK_TARGET: 'new' }));
vi.mock('$lib/services/chainEffects.svelte', () => ({ addTypeToTrack: vi.fn() }));
vi.mock('$lib/services/effectView.svelte', () => ({ openTypeView: vi.fn(), openTypeWhenLanded: vi.fn() }));
vi.mock('$lib/services/trackCommands', () => ({ setTrackInput: vi.fn(), setTrackName: vi.fn() }));
vi.mock('$lib/stores/v6/clipStateStore.svelte', () => ({ clipStateStore: { get emptyAudioTracks() { return live.empty; } } }));
vi.mock('$lib/stores/v6/selectedTrackStore.svelte', () => ({
	selectedTrackStore: { get selectedTrackPath() { return live.selected; } }
}));
vi.mock('$lib/stores/v3/normalized.svelte', () => ({ v3Store: { tracks: live.tracks } }));
vi.mock('$lib/stores/v6/v3ErrorBannerStore.svelte', () => ({ v3ErrorBannerStore: { show: vi.fn() } }));
vi.mock('$lib/utils/logger', () => ({
	logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

import { audioPart } from '$lib/services/audioPart.svelte';
import { addTypeToTrack } from '$lib/services/chainEffects.svelte';
import { openTypeView, openTypeWhenLanded } from '$lib/services/effectView.svelte';
import { setTrackInput, setTrackName } from '$lib/services/trackCommands';
import { prepareForPreset } from '$lib/services/trackPreparation';
import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';
import type { AudioButton } from '$lib/types/sidebar';
import { v3ErrorBannerStore } from '$lib/stores/v6/v3ErrorBannerStore.svelte';

const audio = (id: string, name: string, input = '', effect: AudioButton['effect'] = ''): AudioButton => ({ id, kind: 'audio', name, color: 'green', input, effect });
const GUITAR = audio('g', 'Guitar', '3/4', 'guitar');
const BASS = audio('b', 'Bass', '', 'bass');
const MIC = audio('m', 'Mic', '1');
const prepare = vi.mocked(prepareForPreset);
const cancelView = vi.fn();

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(addTypeToTrack).mockReset().mockResolvedValue();
	vi.mocked(openTypeWhenLanded).mockReturnValue(cancelView);
	prepare.mockReset().mockResolvedValue({ trackPath: 'tracks/5', trackIndex: 5, wasCreated: true, requestId: 'made' });
	live.selected = 'tracks/2';
	live.empty = [];
	live.tracks.clear();
	sidebarStore._resetForTests([GUITAR, BASS, MIC]);
	audioPart._resetForTests();
});

describe('a tap', () => {
	it('makes a new audio track with its name, input and amp', async () => {
		await audioPart.tap(GUITAR);
		expect(prepare).toHaveBeenCalledWith('audio', '', 'new');
		expect(setTrackName).toHaveBeenCalledWith('tracks/5', 'Guitar');
		expect(setTrackInput).toHaveBeenCalledWith('tracks/5', '3/4');
		expect(addTypeToTrack).toHaveBeenCalledWith('tracks/5', 'guitar');
		expect(openTypeWhenLanded).toHaveBeenCalledWith('tracks/5', 'guitar');
	});

	it('loads no device for Mic, and leaves the input alone when none was chosen', async () => {
		await audioPart.tap(MIC);
		expect(addTypeToTrack).not.toHaveBeenCalled();
		vi.mocked(setTrackInput).mockClear();
		await audioPart.tap(BASS);
		expect(addTypeToTrack).toHaveBeenCalledWith('tracks/5', 'bass');
		expect(setTrackInput).not.toHaveBeenCalled();
	});

	it('says when the amp did not load, and leaves the track ready to record', async () => {
		vi.mocked(addTypeToTrack).mockRejectedValue(new Error('Not in your effects folder'));
		await audioPart.tap(GUITAR);
		expect(v3ErrorBannerStore.show).toHaveBeenCalledWith('preset-load-failed', 'Guitar', 'Not in your effects folder');
		expect(setTrackInput).toHaveBeenCalledWith('tracks/5', '3/4');
		expect(audioPart.pending).toBeNull();
		expect(cancelView).toHaveBeenCalled();
	});
});

describe('a second tap', () => {
	it('makes no second track while the first is on its way or has only just landed', async () => {
		const first = audioPart.tap(GUITAR);
		await audioPart.tap(GUITAR);
		await first;
		await audioPart.tap(GUITAR);
		expect(prepare).toHaveBeenCalledTimes(1);
	});

	it("stays on the button's own selected track until it holds a clip", async () => {
		live.selected = 'tracks/5';
		live.tracks.set('tracks/5', { name: 'Guitar' });
		live.empty = [5];
		await audioPart.tap(GUITAR);
		expect(prepare).not.toHaveBeenCalled();
		expect(setTrackInput).toHaveBeenCalledWith('tracks/5', '3/4');
		expect(openTypeView).toHaveBeenCalledWith('tracks/5', 'guitar');
		live.empty = [];
		await audioPart.tap(GUITAR);
		expect(prepare).toHaveBeenCalledTimes(1);
	});

	it('of another button is a new track', async () => {
		live.selected = 'tracks/5';
		live.tracks.set('tracks/5', { name: 'Guitar' });
		live.empty = [5];
		await audioPart.tap(MIC);
		expect(prepare).toHaveBeenCalledTimes(1);
	});

	it('of a namesake is a new track, whatever the selected one is called', async () => {
		const other = audio('g2', 'Guitar', '1');
		sidebarStore._resetForTests([GUITAR, other]);
		vi.useFakeTimers();
		await audioPart.tap(GUITAR);
		vi.advanceTimersByTime(3000);
		vi.useRealTimers();
		live.selected = 'tracks/5';
		live.tracks.set('tracks/5', { name: 'Guitar' });
		live.empty = [5];
		await audioPart.tap(GUITAR);
		expect(prepare).toHaveBeenCalledTimes(1);
		await audioPart.tap(other);
		expect(prepare).toHaveBeenCalledTimes(2);
	});
});
