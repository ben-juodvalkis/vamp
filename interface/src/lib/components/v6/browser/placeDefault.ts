/**
 * A Place's default patch, loaded by the tap that opens the Place (ADR-577):
 * on the selected track while that has no clip, else on a new one. The
 * browser opens over it, so a pick made there lands on the same track.
 *
 * Only the selected track is ever reused. The surface's own choice (any empty
 * track, wherever it is) suits a pick, whose landing track the player has
 * just seen appear; a default that replaced the sound of a track elsewhere
 * would not be noticed.
 */
import { NEW_TRACK_TARGET } from '$lib/services/trackPreparation';
import { clipStateStore } from '$lib/stores/v6/clipStateStore.svelte';
import { presetLandingStore } from '$lib/stores/v6/presetLandingStore.svelte';
import { recentInstrumentsStore } from '$lib/stores/v6/recentInstrumentsStore.svelte';
import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';
import { triggeredSlotsStore } from '$lib/stores/v6/triggeredSlotsStore.svelte';
import { v3Store } from '$lib/stores/v3/normalized.svelte';
import type { DefaultPatch } from '$lib/types/sidebar';
import { regularTrackIndexOf } from '$lib/utils/livePaths';
import { logger } from '$lib/utils/logger';
import { loadPresetWithVariant } from './utils/presetLoader';

/** How long after a patch lands its track is known from the landing rather than from the store, which follows by a moment. */
const SETTLE_MS = 2000;

export class PlaceDefault {
	private busy = false;
	/** The Place tapped while another's default loads: the last one wins. */
	private queued: string | null = null;
	private landed: { trackPath: string; patch: string; selectedBefore: string; at: number } | null = null;

	/** `failed` says that a load failed. */
	constructor(private failed: (patch: string, err: unknown) => void) {}

	/**
	 * Load the Place's default. Answers the patch, whose folder the browser
	 * opens on; null when there is nothing to load, because the Place has no
	 * default or the track already holds a sound picked from it (a second
	 * look must not undo the pick).
	 */
	tap(place: string): DefaultPatch | null {
		const patch = sidebarStore.defaultOf(place);
		if (!patch) {
			this.queued = null;
			return null;
		}
		if (this.busy) {
			this.queued = place;
			return patch;
		}
		const target = this.target();
		if (target && this.holdsSoundOf(place, patch, target)) return null;
		void this.load(place, patch, target);
		return patch;
	}

	/** A pick was made: a default still waiting its turn must not land on top of it. */
	dropQueued(): void {
		this.queued = null;
	}

	/** The selected track while it can take another sound, else null: a new one. */
	private target(): string | null {
		const selected = selectedTrackStore.selectedTrackPath;
		const l = this.justLanded();
		if (l && !v3Store.tracks.has(l.trackPath) && (selected === l.trackPath || selected === l.selectedBefore)) {
			return l.trackPath;
		}
		const index = regularTrackIndexOf(selected);
		if (index === null || !clipStateStore.emptyMidiTracks.includes(index)) return null;
		// A take waiting for its bar has no clip yet, and is not to lose its sound.
		const slots = v3Store.tracks.get(selected)?.slots.keys() ?? [];
		return [...slots].some((slot) => triggeredSlotsStore.has(slot)) ? null : selected;
	}

	private justLanded() {
		return this.landed && Date.now() - this.landed.at < SETTLE_MS ? this.landed : null;
	}

	private holdsSoundOf(place: string, patch: DefaultPatch, target: string): boolean {
		const held = v3Store.tracks.get(target)?.preset || this.landedOn(target);
		if (!held) return false;
		if (held === patch.fullPath) return true;
		return recentInstrumentsStore.items.some((item) => item.kind === 'preset' && item.fullPath === held && item.vendorId === place);
	}

	private landedOn(target: string): string {
		const l = this.justLanded();
		return l?.trackPath === target ? l.patch : '';
	}

	private async load(place: string, patch: DefaultPatch, target: string | null): Promise<void> {
		const selectedBefore = selectedTrackStore.selectedTrackPath;
		this.busy = true;
		if (target) presetLandingStore.markPending(target, patch.name);
		try {
			const trackPath = await loadPresetWithVariant(patch, place, undefined, target ?? NEW_TRACK_TARGET);
			if (trackPath) this.landed = { trackPath, patch: patch.fullPath, selectedBefore, at: Date.now() };
		} catch (err) {
			logger.error('Default patch load failed', { component: 'placeDefault', patch: patch.fullPath, err: String(err) });
			presetLandingStore.clear();
			this.failed(patch.name, err);
		}
		this.busy = false;
		const next = this.queued;
		this.queued = null;
		if (next) this.tap(next);
	}
}
