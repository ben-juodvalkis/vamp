/**
 * The clip a first step makes on a track with none playing (ADR-480): the
 * Drum Rack view's pad strip and the full-screen editor (ADR-587) both
 * start one here.
 */

import { session } from '$lib/stores/session.svelte';
import { v3Store } from '$lib/stores/v3/normalized.svelte';
import { sceneWindowStore } from '$lib/stores/v6/sceneWindowStore.svelte';
import { triggeredSlotsStore } from '$lib/stores/v6/triggeredSlotsStore.svelte';
import { sendClipCreate } from '$lib/services/clipCommands';
import { logger } from '$lib/utils/logger';
import { slotForNewClip } from './padNotesStrip';

/**
 * Make a clip `lengthBeats` long on the track and fire it, in the pedal's
 * slot when that is empty, else the track's first empty one. The slot's
 * path, or null when the track has no empty slot.
 */
export function makeClipOnTrack(trackPath: string, lengthBeats: number): string | null {
	const track = v3Store.tracks.get(trackPath);
	const slotAt = (i: number) => `${trackPath}/slots/${i}`;
	const index = slotForNewClip(
		(i) => {
			const slot = track?.slots.get(slotAt(i));
			return !slot || (slot.state === 'empty' && !slot.clip);
		},
		sceneWindowStore.sceneCount,
		session.selectedSceneIndex
	);
	if (index === null) {
		logger.info('No empty slot for a new clip', { trackPath });
		return null;
	}
	const slotPath = slotAt(index);
	sendClipCreate(slotPath, lengthBeats);
	triggeredSlotsStore.markPending(slotPath);
	return slotPath;
}
