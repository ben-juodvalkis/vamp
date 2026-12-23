/**
 * A folder button's patch, loaded by the tap that opens the button (ADR-577):
 * on the selected track while that has no clip, else on a new one. The
 * browser opens over it, so a pick made there lands on the same track.
 *
 * Only the selected track is ever reused. The surface's own choice (any empty
 * track, wherever it is) suits a pick, whose landing track the player has
 * just seen appear; a default that replaced the sound of a track elsewhere
 * would not be noticed.
 */
import { instrumentDisplayCoordinator } from '$lib/services/instrumentDisplayCoordinator.svelte';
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
import type { BrowserVendor } from './utils/vendorModel';

/** How long after a patch lands its track is known from the landing rather than from the store, which follows by a moment. */
const SETTLE_MS = 2000;

/** A folder button as the browser holds it: `vendorId` is its Place's (`place:<id>`). */
type PatchButton = Pick<BrowserVendor, 'id' | 'vendorId'>;

export class PlaceDefault {
	private busy = false;
	/** The button tapped while another's patch loads: the last one wins. */
	private queued: PatchButton | null = null;
	/** The button each file was last picked through: two buttons can show one folder. */
	private pickedThrough = new Map<string, string>();
	private landed: { trackPath: string; patch: string; selectedBefore: string; at: number } | null = null;

	/** `failed` says that a load failed. */
	constructor(private failed: (patch: string, err: unknown) => void) {}

	/**
	 * Load the button's patch. Answers it, for the browser to open on its
	 * folder; null when there is nothing to load, because the button has none
	 * or the track already holds a sound picked through it (a second look
	 * must not undo the pick), whose view it shows instead.
	 */
	tap(button: PatchButton): DefaultPatch | null {
		const patch = sidebarStore.patchOf(button.id);
		if (!patch) {
			this.queued = null;
			return null;
		}
		if (this.busy) {
			this.queued = button;
			return patch;
		}
		const target = this.target();
		if (target && this.holdsSoundOf(button, patch, target)) {
			void instrumentDisplayCoordinator.showInstrumentOn(target);
			return null;
		}
		void this.load(button, patch, target);
		return patch;
	}

	/** `file` was picked through this button; a patch still waiting its turn must not land on top of it. */
	picked(file: string, buttonId: string | null): void {
		this.queued = null;
		if (buttonId) this.pickedThrough.set(file, buttonId);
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

	private holdsSoundOf(button: PatchButton, patch: DefaultPatch, target: string): boolean {
		const held = v3Store.tracks.get(target)?.preset || this.landedOn(target);
		if (!held) return false;
		if (held === patch.fullPath) return true;
		const through = this.pickedThrough.get(held);
		if (through) return through === button.id;
		// Picked before this page was opened: Recent names the folder, which is
		// the button only where no other shows it.
		const shown = sidebarStore.byId(button.id);
		if (shown?.kind !== 'folder' || sidebarStore.usesOf(shown.place) > 1) return false;
		return recentInstrumentsStore.items.some((item) => item.kind === 'preset' && item.fullPath === held && item.vendorId === button.vendorId);
	}

	private landedOn(target: string): string {
		const l = this.justLanded();
		return l?.trackPath === target ? l.patch : '';
	}

	private async load(button: PatchButton, patch: DefaultPatch, target: string | null): Promise<void> {
		const selectedBefore = selectedTrackStore.selectedTrackPath;
		this.busy = true;
		if (target) presetLandingStore.markPending(target, patch.name);
		try {
			const trackPath = await loadPresetWithVariant(patch, button.vendorId, undefined, target ?? NEW_TRACK_TARGET);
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
