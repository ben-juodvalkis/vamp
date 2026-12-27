/**
 * A folder button's patch, loaded by the tap that opens the button (ADR-577):
 * on the selected track while that has no clip, else on a new one. The
 * browser opens over it, so a pick made there lands on the same track.
 *
 * Only the selected track is ever reused. The surface's own choice (any empty
 * track, wherever it is) suits a pick, whose landing track the player has
 * just seen appear; a default that replaced the sound of a track elsewhere
 * would not be noticed.
 *
 * The track is there from the touch, before the finger has chosen a sound
 * (`touch`, ADR-585); what it lifts on loads there (`keep`), and a finger
 * that lifts on no sound takes it away again (`takeBack`).
 */
import { instrumentDisplayCoordinator } from '$lib/services/instrumentDisplayCoordinator.svelte';
import { discardTrack, NEW_TRACK_TARGET, prepareForPreset } from '$lib/services/trackPreparation';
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
	private queued: { button: PatchButton; patch: DefaultPatch } | null = null;
	/** The empty track a touch is making: its path, or null when Live made none. */
	private making: Promise<string | null> | null = null;
	/** Counts touches: a track being taken back is the next touch's, if one has come. */
	private touches = 0;
	/** That track, by the request that made it, until the touch ends. */
	private made: { requestId: string; trackPath: string } | null = null;
	/** A track being taken back: its path if it stayed after all, else null. */
	private leaving: Promise<string | null> | null = null;
	/** The button each file was last picked through: two buttons can show one folder. */
	private pickedThrough = new Map<string, string>();
	private landed: { trackPath: string; patch: string; selectedBefore: string; at: number } | null = null;

	/** `failed` says that a load failed. */
	constructor(private failed: (patch: string, err: unknown) => void) {}

	/**
	 * A finger on a folder button: an empty MIDI track, unless the selected
	 * one can take a sound. It is made `after` another has gone, since a track
	 * that goes moves the ones past it down.
	 */
	touch(after: Promise<unknown> | null = null): void {
		this.touches++;
		if (this.busy || this.making || (!this.leaving && this.target())) return;
		const selectedBefore = selectedTrackStore.selectedTrackPath;
		const { leaving } = this;
		const make = async () => {
			await after;
			const stayed = await leaving;
			return stayed ? { trackPath: stayed, requestId: '' } : prepareForPreset('midi', '', NEW_TRACK_TARGET);
		};
		this.making = make()
			.then(({ trackPath, requestId }) => {
				this.made = requestId ? { requestId, trackPath } : null;
				this.landed = { trackPath, patch: '', selectedBefore, at: Date.now() };
				return trackPath;
			})
			.catch((err) => {
				// The load makes its own, and says so if that fails too.
				logger.warn('Sidebar touch made no track', { component: 'placeDefault', err: String(err) });
				return null;
			})
			.finally(() => (this.making = null));
	}

	/** The touch ended on something for this track. */
	async keep(): Promise<void> {
		await this.making;
		this.made = null;
	}

	/** The touch ended on nothing for the track it made: the track goes, if it did make one. */
	async takeBack(): Promise<void> {
		const { touches } = this;
		await this.making;
		const { made } = this;
		if (!made || touches !== this.touches) return;
		this.made = null;
		const landed = this.landed;
		this.landed = null;
		const leaving = discardTrack(made.requestId).then((gone) => {
			if (gone) return null;
			this.landed ??= landed;
			return made.trackPath;
		});
		this.leaving = leaving;
		await leaving;
		if (this.leaving === leaving) this.leaving = null;
	}

	/** Load a patch the player let go on, whatever the track holds: a folder's, in the button's slide-out. */
	choose(button: PatchButton, patch: DefaultPatch): void {
		if (this.busy) {
			this.queued = { button, patch };
			return;
		}
		const target = this.making ? null : this.target();
		if (target && (v3Store.tracks.get(target)?.preset || this.landedOn(target)) === patch.fullPath) {
			void instrumentDisplayCoordinator.showInstrumentOn(target);
			return;
		}
		void this.load(button, patch, target);
	}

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
			this.queued = { button, patch };
			return patch;
		}
		const target = this.making ? null : this.target();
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
		// A touch's track is loaded a moment later, when the store may know the track and not yet that it is selected.
		if (l && (!l.patch || !v3Store.tracks.has(l.trackPath)) && (selected === l.trackPath || selected === l.selectedBefore)) {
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
		if (this.making) target = await this.making;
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
		if (next) this.choose(next.button, next.patch);
	}
}
