/**
 * The sidebar's audio buttons (ADR-578, ADR-586): a touch makes an audio
 * track, and where the finger lifts, on the button or on one of those it
 * slides out, says what the track is: its name, its input and its effect,
 * whose view opens.
 *
 * Every press is a new track, except that choosing the same again before its
 * track has a clip stays on that track: it sets the input again and adds
 * nothing. One made by the button's own tap, with no effect on it, takes
 * whatever is chosen next.
 */
import { clipStateStore } from '$lib/stores/v6/clipStateStore.svelte';
import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';
import { v3ErrorBannerStore } from '$lib/stores/v6/v3ErrorBannerStore.svelte';
import { v3Store } from '$lib/stores/v3/normalized.svelte';
import type { AudioButton, AudioSetup } from '$lib/types/sidebar';
import { regularTrackIndexOf } from '$lib/utils/livePaths';
import { logger } from '$lib/utils/logger';
import { addTypeToTrack } from './chainEffects.svelte';
import { openTypeView, openTypeWhenLanded } from './effectView.svelte';
import { setTrackInput, setTrackName } from './trackCommands';
import { discardTrack, NEW_TRACK_TARGET, prepareForPreset } from './trackPreparation';

/** The store follows a new track by a moment: until then a second press is known from here. */
const SETTLE_MS = 2000;

/** A button's track, and the name of what it is set up as; null while it is only made. */
interface OwnTrack {
	path: string;
	name: string | null;
}

const setupsOf = (button: AudioButton): AudioSetup[] => [button, ...(button.choices ?? [])];

class AudioPart {
	/** The id of the button whose track is being set up. */
	pending = $state.raw<string | null>(null);
	private last: { id: string; at: number; track: OwnTrack } | null = null;

	/** The button under the finger, and the track its touch asked for. */
	private held: { id: string; track: Promise<OwnTrack | null> } | null = null;
	/** The request that made that track, if one did. */
	private made: string | null = null;
	private running: Promise<void> = Promise.resolve();
	/** A track on its way out. */
	private leaving: Promise<void> | null = null;

	/** A finger on the button: the track is on its way while it chooses. */
	touch(button: AudioButton): void {
		if (this.pending) return;
		this.made = null;
		this.held = { id: button.id, track: this.open(button) };
	}

	/** The finger lifted on the button, or on `setup`, one of those it slides out. */
	play(button: AudioButton, setup: AudioSetup = button): Promise<void> {
		if (this.pending) return this.running;
		if (this.held?.id !== button.id) this.touch(button);
		const { track } = this.held!;
		this.held = null;
		this.pending = button.id;
		return (this.running = this.setUp(button, setup, track).finally(() => (this.pending = null)));
	}

	/** The finger left without choosing (ADR-585): the track its touch made goes, while it is empty. */
	takeBack(): Promise<void> {
		const { held } = this;
		this.held = null;
		if (!held) return Promise.resolve();
		const leaving = (async () => {
			await held.track;
			const { made } = this;
			this.made = null;
			if (made && (await discardTrack(made))) this.last = null;
		})();
		this.leaving = leaving;
		return leaving.finally(() => {
			if (this.leaving === leaving) this.leaving = null;
		});
	}

	private async open(button: AudioButton): Promise<OwnTrack | null> {
		if (this.leaving) await this.leaving;
		return this.ownTrack(button) ?? this.create(button);
	}

	/** A new audio track, named for the button until something is chosen; null when Live made none, which is said. */
	private async create(button: AudioButton): Promise<OwnTrack | null> {
		try {
			const { trackPath, requestId } = await prepareForPreset('audio', '', NEW_TRACK_TARGET);
			const track: OwnTrack = { path: trackPath, name: null };
			this.made = requestId;
			this.last = { id: button.id, at: Date.now(), track };
			setTrackName(trackPath, button.name);
			return track;
		} catch (err) {
			this.fail(button.name, err);
			return null;
		}
	}

	private async setUp(button: AudioButton, setup: AudioSetup, opened: Promise<OwnTrack | null>): Promise<void> {
		let track = await opened;
		if (track && track.name === setup.name) {
			// Set up as this already. Only just: Live is still at it.
			if (this.last?.track === track && Date.now() - this.last.at < SETTLE_MS) return;
			this.route(track.path, setup);
			if (setup.effect) openTypeView(track.path, setup.effect);
			return;
		}
		// It holds another of the button's effects: this one is a track of its own.
		const plain = track && (track.name === null || (track.name === button.name && !button.effect));
		if (track && !plain) track = await this.create(button);
		if (!track) return;

		track.name = setup.name;
		this.last = { id: button.id, at: Date.now(), track };
		if (setup.name !== button.name) setTrackName(track.path, setup.name);
		this.route(track.path, setup);
		if (!setup.effect) return;
		const cancelView = openTypeWhenLanded(track.path, setup.effect);
		try {
			await addTypeToTrack(track.path, setup.effect);
		} catch (err) {
			cancelView();
			this.fail(setup.name, err);
		}
	}

	private fail(name: string, err: unknown): void {
		logger.error('Audio part failed', { component: 'audioPart', name, err: String(err) });
		v3ErrorBannerStore.show('preset-load-failed', name, err instanceof Error ? err.message : String(err));
	}

	/** The track this button made last, or the selected one when it is the button's and nothing is recorded on it. */
	private ownTrack(button: AudioButton): OwnTrack | null {
		const mine = this.last?.id === button.id;
		if (this.last && mine && Date.now() - this.last.at < SETTLE_MS) return this.last.track;
		const path = selectedTrackStore.selectedTrackPath;
		const index = regularTrackIndexOf(path);
		if (index === null || !clipStateStore.emptyAudioTracks.includes(index)) return null;
		const name = v3Store.tracks.get(path)?.name;
		const makes = (b: AudioButton) => setupsOf(b).some((s) => s.name === name);
		if (name === undefined || !makes(button)) return null;
		// Two buttons that make tracks of one name: whose this is, only the last press can say.
		const namesakes = sidebarStore.buttons.filter((b) => b.kind === 'audio' && makes(b)).length;
		return namesakes > 1 && !mine ? null : { path, name };
	}

	private route(trackPath: string, { input }: AudioSetup): void {
		if (input) setTrackInput(trackPath, input);
	}

	_resetForTests(): void {
		this.pending = null;
		this.last = null;
		this.held = null;
		this.made = null;
		this.leaving = null;
		this.running = Promise.resolve();
	}
}

export const audioPart = new AudioPart();
