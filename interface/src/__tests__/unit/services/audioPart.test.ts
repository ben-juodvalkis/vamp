/** The sidebar's Guitar, Bass and Mic (ADR-578): the track, its input and its amp. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const live = vi.hoisted(() => ({ selected: 'tracks/2', empty: [] as number[], tracks: new Map<string, { name: string }>() }));
vi.mock('$lib/services/trackPreparation', () => ({ prepareForPreset: vi.fn(), NEW_TRACK_TARGET: 'new' }));
vi.mock('$lib/services/chainEffects.svelte', () => ({ addTypeToTrack: vi.fn() }));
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
import { setTrackInput, setTrackName } from '$lib/services/trackCommands';
import { prepareForPreset } from '$lib/services/trackPreparation';
import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';
import { v3ErrorBannerStore } from '$lib/stores/v6/v3ErrorBannerStore.svelte';

const prepare = vi.mocked(prepareForPreset);

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(addTypeToTrack).mockReset().mockResolvedValue();
	prepare.mockReset().mockResolvedValue({ trackPath: 'tracks/5', trackIndex: 5, wasCreated: true });
	live.selected = 'tracks/2';
	live.empty = [];
	live.tracks.clear();
	sidebarStore._resetForTests({ inputs: { guitar: '3/4', mic: '1' } });
	audioPart._resetForTests();
});

describe('a tap', () => {
	it('makes a new audio track with its name, input and amp', async () => {
		await audioPart.tap('guitar');
		expect(prepare).toHaveBeenCalledWith('audio', '', 'new');
		expect(setTrackName).toHaveBeenCalledWith('tracks/5', 'Guitar');
		expect(setTrackInput).toHaveBeenCalledWith('tracks/5', '3/4');
		expect(addTypeToTrack).toHaveBeenCalledWith('tracks/5', 'guitar');
	});

	it('loads no device for Mic, and leaves the input alone when none was chosen', async () => {
		await audioPart.tap('mic');
		expect(addTypeToTrack).not.toHaveBeenCalled();
		vi.mocked(setTrackInput).mockClear();
		await audioPart.tap('bass');
		expect(addTypeToTrack).toHaveBeenCalledWith('tracks/5', 'bass');
		expect(setTrackInput).not.toHaveBeenCalled();
	});

	it('says when the amp did not load, and leaves the track ready to record', async () => {
		vi.mocked(addTypeToTrack).mockRejectedValue(new Error('Not in your effects folder'));
		await audioPart.tap('guitar');
		expect(v3ErrorBannerStore.show).toHaveBeenCalledWith('preset-load-failed', 'Guitar', 'Not in your effects folder');
		expect(setTrackInput).toHaveBeenCalledWith('tracks/5', '3/4');
		expect(audioPart.pending).toBeNull();
	});
});

describe('a second tap', () => {
	it('makes no second track while the first is on its way or has only just landed', async () => {
		const first = audioPart.tap('guitar');
		await audioPart.tap('guitar');
		await first;
		await audioPart.tap('guitar');
		expect(prepare).toHaveBeenCalledTimes(1);
	});

	it("stays on the button's own selected track until it holds a clip", async () => {
		live.selected = 'tracks/5';
		live.tracks.set('tracks/5', { name: 'Guitar' });
		live.empty = [5];
		await audioPart.tap('guitar');
		expect(prepare).not.toHaveBeenCalled();
		expect(setTrackInput).toHaveBeenCalledWith('tracks/5', '3/4');
		live.empty = [];
		await audioPart.tap('guitar');
		expect(prepare).toHaveBeenCalledTimes(1);
	});

	it('of another button is a new track', async () => {
		live.selected = 'tracks/5';
		live.tracks.set('tracks/5', { name: 'Guitar' });
		live.empty = [5];
		await audioPart.tap('mic');
		expect(prepare).toHaveBeenCalledTimes(1);
	});
});
