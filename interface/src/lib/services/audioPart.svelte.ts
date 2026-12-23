/**
 * The sidebar's audio buttons (ADR-578, ADR-579): one tap makes an audio
 * track ready to record, named for the button, on the button's input, with
 * its effect, whose view it opens.
 *
 * Every tap is a new track, except that a second tap on a button before its
 * track has a clip stays on that track: it sets the input again and adds
 * nothing.
 */
import { clipStateStore } from '$lib/stores/v6/clipStateStore.svelte';
import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';
import { v3ErrorBannerStore } from '$lib/stores/v6/v3ErrorBannerStore.svelte';
import { v3Store } from '$lib/stores/v3/normalized.svelte';
import type { AudioButton } from '$lib/types/sidebar';
import { regularTrackIndexOf } from '$lib/utils/livePaths';
import { logger } from '$lib/utils/logger';
import { addTypeToTrack } from './chainEffects.svelte';
import { openTypeView, openTypeWhenLanded } from './effectView.svelte';
import { setTrackInput, setTrackName } from './trackCommands';
import { discardTrack, NEW_TRACK_TARGET, prepareForPreset } from './trackPreparation';

/** The store follows a new track by a moment: until then a second tap is known from here. */
const SETTLE_MS = 2000;

class AudioPart {
	/** The id of the button whose track is on its way. */
	pending = $state.raw<string | null>(null);
	private last: { id: string; at: number } | null = null;

	/** The last tap still at work, and the request that made its track, if it made one. */
	private running: Promise<void> = Promise.resolve();
	private made: string | null = null;

	tap(button: AudioButton): Promise<void> {
		if (this.pending) return this.running;
		this.made = null;
		return (this.running = this.start(button));
	}

	/** The finger that tapped slid off to something else (ADR-585): the track that tap made goes, while it is empty. */
	async takeBack(): Promise<void> {
		await this.running;
		const { made } = this;
		this.made = null;
		if (made && (await discardTrack(made))) this.last = null;
	}

	private async start(button: AudioButton): Promise<void> {
		if (this.last?.id === button.id && Date.now() - this.last.at < SETTLE_MS) return;
		const ready = this.readyTrack(button);
		if (ready) {
			this.route(ready, button);
			if (button.effect) openTypeView(ready, button.effect);
			return;
		}

		this.pending = button.id;
		let cancelView = () => {};
		try {
			const { trackPath, requestId } = await prepareForPreset('audio', '', NEW_TRACK_TARGET);
			this.made = requestId;
			this.last = { id: button.id, at: Date.now() };
			setTrackName(trackPath, button.name);
			this.route(trackPath, button);
			if (button.effect) {
				cancelView = openTypeWhenLanded(trackPath, button.effect);
				await addTypeToTrack(trackPath, button.effect);
			}
		} catch (err) {
			cancelView();
			logger.error('Audio part failed', { component: 'audioPart', button: button.name, err: String(err) });
			v3ErrorBannerStore.show('preset-load-failed', button.name, err instanceof Error ? err.message : String(err));
		} finally {
			this.pending = null;
		}
	}

	/** The selected track when it is this button's own and nothing is recorded on it. */
	private readyTrack(button: AudioButton): string | null {
		const path = selectedTrackStore.selectedTrackPath;
		const index = regularTrackIndexOf(path);
		if (index === null || !clipStateStore.emptyAudioTracks.includes(index)) return null;
		if (v3Store.tracks.get(path)?.name !== button.name) return null;
		// Two buttons of one name make tracks of one name: whose this is, only the last tap can say.
		const namesakes = sidebarStore.buttons.filter((b) => b.kind === 'audio' && b.name === button.name).length;
		return namesakes > 1 && this.last?.id !== button.id ? null : path;
	}

	private route(trackPath: string, button: AudioButton): void {
		if (button.input) setTrackInput(trackPath, button.input);
	}

	_resetForTests(): void {
		this.pending = null;
		this.last = null;
		this.made = null;
		this.running = Promise.resolve();
	}
}

export const audioPart = new AudioPart();
