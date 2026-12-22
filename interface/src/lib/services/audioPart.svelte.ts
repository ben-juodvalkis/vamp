/**
 * The sidebar's Guitar, Bass and Mic (ADR-578): one tap makes an audio track
 * ready to record, named for the button, on the button's own input, with the
 * amp rack of the same name (none for Mic).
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
import { setTrackInput, setTrackName } from './trackCommands';
import { NEW_TRACK_TARGET, prepareForPreset } from './trackPreparation';

export const AUDIO_BUTTON_LABELS: Record<AudioButton, string> = { guitar: 'Guitar', bass: 'Bass', mic: 'Mic' };

/** The store follows a new track by a moment: until then a second tap is known from here. */
const SETTLE_MS = 2000;

class AudioPart {
	/** The button whose track is on its way. */
	pending = $state.raw<AudioButton | null>(null);
	private last: { button: AudioButton; at: number } | null = null;

	async tap(button: AudioButton): Promise<void> {
		if (this.pending) return;
		if (this.last?.button === button && Date.now() - this.last.at < SETTLE_MS) return;
		const label = AUDIO_BUTTON_LABELS[button];
		const ready = this.readyTrack(label);
		if (ready) return this.route(ready, button);

		this.pending = button;
		try {
			const { trackPath } = await prepareForPreset('audio', '', NEW_TRACK_TARGET);
			this.last = { button, at: Date.now() };
			setTrackName(trackPath, label);
			this.route(trackPath, button);
			if (button !== 'mic') await addTypeToTrack(trackPath, button);
		} catch (err) {
			logger.error('Audio part failed', { component: 'audioPart', button, err: String(err) });
			v3ErrorBannerStore.show('preset-load-failed', label, err instanceof Error ? err.message : String(err));
		} finally {
			this.pending = null;
		}
	}

	/** The selected track when it is this button's own and nothing is recorded on it. */
	private readyTrack(label: string): string | null {
		const path = selectedTrackStore.selectedTrackPath;
		const index = regularTrackIndexOf(path);
		if (index === null || !clipStateStore.emptyAudioTracks.includes(index)) return null;
		return v3Store.tracks.get(path)?.name === label ? path : null;
	}

	private route(trackPath: string, button: AudioButton): void {
		const input = sidebarStore.inputOf(button);
		if (input) setTrackInput(trackPath, input);
	}

	_resetForTests(): void {
		this.pending = null;
		this.last = null;
	}
}

export const audioPart = new AudioPart();
