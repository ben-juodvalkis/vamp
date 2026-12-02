/**
 * Clip Display Coordinator
 * Coordinates between detail clip changes and central display.
 *
 * Also opens the clip view when a recording on the selected track
 * finishes (2026-12-01): the moment the track's clip leaves the
 * recording status (2 → playing or stopped), the take is focused in
 * Live and the central display switches to the clip view on it. Not
 * when the recording starts, and not for a take on another track.
 */

import { untrack } from 'svelte';
import { session } from '$lib/stores/session.svelte';
import { centralDisplayStore } from '$lib/stores/v6/centralDisplayStore.svelte';
import { playingClipsStore } from '$lib/stores/v6/playingClipsStore.svelte';
import { browser } from '$app/environment';
import { logger } from '$lib/utils/logger';

/** `playingClipsStore` status: 0 stopped, 1 playing, 2 recording. */
const STATUS_RECORDING = 2;

export interface RecordWatch {
	trackPath: string;
	status: number;
	slotIdx: number;
}

/**
 * The slot whose recording just finished, or null. A take is done when the
 * same track's status leaves recording; a selection change in between says
 * nothing (the take was watched on another track).
 */
export function finishedRecordingSlot(prev: RecordWatch | null, next: RecordWatch): number | null {
	if (!prev || prev.trackPath !== next.trackPath) return null;
	if (prev.status !== STATUS_RECORDING || next.status === STATUS_RECORDING) return null;
	return prev.slotIdx >= 0 ? prev.slotIdx : null;
}

class ClipDisplayCoordinator {
	private currentClipIndices: { track: number; scene: number } | null = null;
	private lastRecordWatch: RecordWatch | null = null;
	// See the note on InstrumentDisplayCoordinator.disposeEffects: an
	// $effect.root whose disposer is dropped can never be stopped.
	private disposeEffects: (() => void) | null = null;

	/**
	 * Initialize the coordinator
	 * Sets up subscriptions to detail clip changes
	 */
	initialize() {
		logger.debug('Initializing...', { component: 'clipDisplayCoordinator' });

		if (!browser) return;

		// Idempotent — a second root would handle every focus change twice.
		if (this.disposeEffects) {
			logger.debug('Already initialized, ignoring', { component: 'clipDisplayCoordinator' });
			return;
		}

		// PR-5e1: watch Python-surface focusedClipIndices rather than
		// legacy M4L detailClipIndices. The central-display auto-switch
		// now follows the v3 focus channel so it keeps working even
		// while the liveAPI-v6.js selectedClipChanged outlet is broken.
		this.disposeEffects = $effect.root(() => {
			$effect(() => {
				const clipIndices = session.focusedClipIndices;
				// Untracked: the handler reads the central view and, on a clip
				// view, writes a new one — tracked, any switch to the clip view
				// re-ran this effect into itself (effect_update_depth_exceeded).
				untrack(() => this.handleDetailClipChange(clipIndices));
			});
			$effect(() => {
				const trackIndex = session.selectedTrackIndex;
				const trackPath = `tracks/${trackIndex}`;
				const status = trackIndex >= 0 ? playingClipsStore.liveStatus(trackPath) : 0;
				const slotIdx = playingClipsStore.get(trackPath)?.slotIdx ?? -1;
				// Untracked: the handler reads and writes the central view.
				untrack(() => this.handleRecordStatus(trackIndex, { trackPath, status, slotIdx }));
			});
		});

		logger.debug('Initialized successfully', { component: 'clipDisplayCoordinator' });
	}

	/**
	 * Handle detail clip changes
	 * Updates display if already showing clip view
	 */
	private handleDetailClipChange(clipIndices: { track: number; scene: number } | null) {
		// Store current state
		this.currentClipIndices = clipIndices;

		if (!clipIndices) {
			logger.debug('No detail clip selected', { component: 'clipDisplayCoordinator' });

			// If showing clip view, clear the clip data but keep the view type
			const currentView = centralDisplayStore.view;
			if (currentView.type === 'clip') {
				logger.debug('Clearing clip data (keeping view type)', { component: 'clipDisplayCoordinator' });
				centralDisplayStore.setView('clip', undefined, { clipIndices: null });
			}
			return;
		}

		logger.debug('Detail clip detected', {
			component: 'clipDisplayCoordinator',
			track: clipIndices.track,
			scene: clipIndices.scene
		});

		// Only auto-update display if we're already showing a clip view
		// This prevents stealing focus from other views like device effects
		const currentView = centralDisplayStore.view;
		if (currentView.type === 'clip') {
			logger.debug('Updating clip view automatically', { component: 'clipDisplayCoordinator' });
			centralDisplayStore.setView('clip', undefined, { clipIndices });
		} else {
			logger.debug('Not updating display', {
				component: 'clipDisplayCoordinator',
				currentViewType: currentView.type
			});
		}
	}

	/**
	 * A take on the selected track finished: focus it in Live (the clip
	 * view shows Live's focused clip) and open the clip view on it.
	 */
	private handleRecordStatus(trackIndex: number, next: RecordWatch) {
		const prev = this.lastRecordWatch;
		this.lastRecordWatch = next;
		if (trackIndex < 0) return;
		const scene = finishedRecordingSlot(prev, next);
		if (scene === null) return;
		logger.debug('Recording finished — showing its clip', {
			component: 'clipDisplayCoordinator',
			track: trackIndex,
			scene
		});
		// Lazy: a static import would hang the whole OSC client off this
		// coordinator's import graph (centralDisplayStore imports it lazily too).
		const slotPath = `${next.trackPath}/slots/${scene}`;
		import('$lib/services/clipCommands').then(({ sendClipFocus }) => sendClipFocus(slotPath));
		centralDisplayStore.setView('clip', undefined, { clipIndices: { track: trackIndex, scene } });
	}

	/**
	 * Get the current clip indices
	 */
	getCurrentClipIndices(): { track: number; scene: number } | null {
		return this.currentClipIndices;
	}

	/**
	 * Show the current clip in the central display
	 * This is the main public API for "show me the current clip controls"
	 */
	showCurrentClip() {
		logger.debug('showCurrentClip() called', { component: 'clipDisplayCoordinator' });

		const clipIndices = this.currentClipIndices || session.focusedClipIndices;

		if (!clipIndices) {
			logger.debug('No clip selected, showing empty clip view', { component: 'clipDisplayCoordinator' });
			centralDisplayStore.setView('clip', undefined, { clipIndices: null });
			return;
		}

		logger.debug('Showing clip view', { component: 'clipDisplayCoordinator' });
		centralDisplayStore.setView('clip', undefined, { clipIndices });
	}

	/**
	 * Cleanup
	 */
	destroy() {
		logger.debug('Cleaning up...', { component: 'clipDisplayCoordinator' });
		this.disposeEffects?.();
		this.disposeEffects = null;
		this.currentClipIndices = null;
		this.lastRecordWatch = null;
	}
}

// Export singleton instance
export const clipDisplayCoordinator = new ClipDisplayCoordinator();
