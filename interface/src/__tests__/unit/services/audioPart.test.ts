/** The sidebar's audio buttons (ADR-578, ADR-579): the track, its input and its effect. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const live = vi.hoisted(() => ({ selected: 'tracks/2', empty: [] as number[], tracks: new Map<string, { name: string }>() }));
vi.mock('$lib/services/trackPreparation', () => ({ prepareForPreset: vi.fn(), discardTrack: vi.fn(), NEW_TRACK_TARGET: 'new' }));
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
import { discardTrack, prepareForPreset } from '$lib/services/trackPreparation';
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
		await audioPart.play(GUITAR);
		expect(prepare).toHaveBeenCalledWith('audio', '', 'new');
		expect(setTrackName).toHaveBeenCalledWith('tracks/5', 'Guitar');
		expect(setTrackInput).toHaveBeenCalledWith('tracks/5', '3/4');
		expect(addTypeToTrack).toHaveBeenCalledWith('tracks/5', 'guitar');
		expect(openTypeWhenLanded).toHaveBeenCalledWith('tracks/5', 'guitar');
	});

	it('loads no device for Mic, and leaves the input alone when none was chosen', async () => {
		await audioPart.play(MIC);
		expect(addTypeToTrack).not.toHaveBeenCalled();
		vi.mocked(setTrackInput).mockClear();
		await audioPart.play(BASS);
		expect(addTypeToTrack).toHaveBeenCalledWith('tracks/5', 'bass');
		expect(setTrackInput).not.toHaveBeenCalled();
	});

	it('says when the amp did not load, and leaves the track ready to record', async () => {
		vi.mocked(addTypeToTrack).mockRejectedValue(new Error('Not in your effects folder'));
		await audioPart.play(GUITAR);
		expect(v3ErrorBannerStore.show).toHaveBeenCalledWith('preset-load-failed', 'Guitar', 'Not in your effects folder');
		expect(setTrackInput).toHaveBeenCalledWith('tracks/5', '3/4');
		expect(audioPart.pending).toBeNull();
		expect(cancelView).toHaveBeenCalled();
	});
});

describe('a second tap', () => {
	it('makes no second track while the first is on its way or has only just landed', async () => {
		const first = audioPart.play(GUITAR);
		await audioPart.play(GUITAR);
		await first;
		await audioPart.play(GUITAR);
		expect(prepare).toHaveBeenCalledTimes(1);
	});

	it("stays on the button's own selected track until it holds a clip", async () => {
		live.selected = 'tracks/5';
		live.tracks.set('tracks/5', { name: 'Guitar' });
		live.empty = [5];
		await audioPart.play(GUITAR);
		expect(prepare).not.toHaveBeenCalled();
		expect(setTrackInput).toHaveBeenCalledWith('tracks/5', '3/4');
		expect(openTypeView).toHaveBeenCalledWith('tracks/5', 'guitar');
		live.empty = [];
		await audioPart.play(GUITAR);
		expect(prepare).toHaveBeenCalledTimes(1);
	});

	it('of another button is a new track', async () => {
		live.selected = 'tracks/5';
		live.tracks.set('tracks/5', { name: 'Guitar' });
		live.empty = [5];
		await audioPart.play(MIC);
		expect(prepare).toHaveBeenCalledTimes(1);
	});

	it('of a namesake is a new track, whatever the selected one is called', async () => {
		const other = audio('g2', 'Guitar', '1');
		sidebarStore._resetForTests([GUITAR, other]);
		vi.useFakeTimers();
		await audioPart.play(GUITAR);
		vi.advanceTimersByTime(3000);
		vi.useRealTimers();
		live.selected = 'tracks/5';
		live.tracks.set('tracks/5', { name: 'Guitar' });
		live.empty = [5];
		await audioPart.play(GUITAR);
		expect(prepare).toHaveBeenCalledTimes(1);
		await audioPart.play(other);
		expect(prepare).toHaveBeenCalledTimes(2);
	});
});

describe('one button that slides out its tracks (ADR-586)', () => {
	const setup = (name: string, input: string, effect: AudioButton['effect']) => ({ name, input, effect });
	const [G, B, M] = [setup('Guitar', '3/4', 'guitar'), setup('Bass', '1', 'bass'), setup('Mic', '2', '')];
	const AUDIO: AudioButton = { ...audio('a', 'Audio'), choices: [G, B, M] };
	const settled = () => vi.setSystemTime(Date.now() + 3000);
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['Date'] });
		sidebarStore._resetForTests([AUDIO]);
		vi.mocked(discardTrack).mockReset().mockResolvedValue(true);
	});
	afterEach(() => vi.useRealTimers());
	const onTrack = (name: string) => {
		live.selected = 'tracks/5';
		live.tracks.set('tracks/5', { name });
		live.empty = [5];
	};

	it('makes the track at the touch, and sets it up as what the finger lifts on', async () => {
		audioPart.touch(AUDIO);
		expect(prepare).toHaveBeenCalledTimes(1);
		expect(audioPart.pending).toBeNull();
		await audioPart.play(AUDIO, B);
		expect(prepare).toHaveBeenCalledTimes(1);
		expect(setTrackName).toHaveBeenLastCalledWith('tracks/5', 'Bass');
		expect(setTrackInput).toHaveBeenCalledWith('tracks/5', '1');
		expect(vi.mocked(addTypeToTrack).mock.calls).toEqual([['tracks/5', 'bass']]);
	});

	it('takes the track away when nothing is chosen, and makes the next one after it has gone', async () => {
		let gone = (_: boolean) => {};
		vi.mocked(discardTrack).mockReturnValueOnce(new Promise((resolve) => (gone = resolve)));
		audioPart.touch(AUDIO);
		const left = audioPart.takeBack();
		const next = audioPart.play(AUDIO, G);
		await vi.waitFor(() => expect(discardTrack).toHaveBeenCalledWith('made'));
		expect(prepare).toHaveBeenCalledTimes(1);
		gone(true);
		await Promise.all([left, next]);
		expect(prepare).toHaveBeenCalledTimes(2);
		expect(vi.mocked(addTypeToTrack).mock.calls).toEqual([['tracks/5', 'guitar']]);
	});

	it('stays on an empty track for the same choice, and makes another for a different one', async () => {
		onTrack('Guitar');
		await audioPart.play(AUDIO, G);
		expect(prepare).not.toHaveBeenCalled();
		expect(openTypeView).toHaveBeenCalledWith('tracks/5', 'guitar');
		settled();
		await audioPart.play(AUDIO, B);
		expect(prepare).toHaveBeenCalledTimes(1);
		expect(vi.mocked(addTypeToTrack).mock.calls).toEqual([['tracks/5', 'bass']]);
	});

	it('makes another for a different choice straight after the first', async () => {
		await audioPart.play(AUDIO, G);
		await audioPart.play(AUDIO, M);
		expect(prepare).toHaveBeenCalledTimes(2);
		expect(setTrackName).toHaveBeenLastCalledWith('tracks/5', 'Mic');
	});

	it('turns the plain track of a tap into what is chosen next', async () => {
		onTrack('Audio');
		await audioPart.play(AUDIO, G);
		expect(prepare).not.toHaveBeenCalled();
		expect(setTrackName).toHaveBeenCalledWith('tracks/5', 'Guitar');
		expect(vi.mocked(addTypeToTrack).mock.calls).toEqual([['tracks/5', 'guitar']]);
	});

	it('never takes away a track that was there before the touch', async () => {
		onTrack('Guitar');
		audioPart.touch(AUDIO);
		await audioPart.takeBack();
		expect(discardTrack).not.toHaveBeenCalled();
	});
});
