/**
 * A tap on a Place's rail button with the browser closed (ADR-577): the
 * Place's next sound on the selected track while that track holds no clip,
 * else its first on a new one. The browser never opens; the button wears the
 * sound's name while it loads.
 *
 * Only the selected track is ever reused. The surface's own choice (any empty
 * track, wherever it is) is right for a browser that shows where a pick will
 * land, and wrong for a tap that shows nothing.
 */
import type { Preset } from '$lib/services/adapters';
import { NEW_TRACK_TARGET } from '$lib/services/trackPreparation';
import { clipStateStore } from '$lib/stores/v6/clipStateStore.svelte';
import { presetLandingStore } from '$lib/stores/v6/presetLandingStore.svelte';
import { quickSoundsStore } from '$lib/stores/v6/quickSoundsStore.svelte';
import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
import { triggeredSlotsStore } from '$lib/stores/v6/triggeredSlotsStore.svelte';
import { v3Store } from '$lib/stores/v3/normalized.svelte';
import { regularTrackIndexOf } from '$lib/utils/livePaths';
import { logger } from '$lib/utils/logger';
import { loadPresetWithVariant } from './utils/presetLoader';
import { soundAfter } from './utils/quickPlaceModel';

/** How long after a sound lands its track is known from the landing rather than from the store, which follows by a moment. */
const SETTLE_MS = 2000;

export interface QuickPlaceDeps {
	/** The tap has nothing to load: open the browser on the Place. */
	open(place: string): void;
	/** A load failed: say so. */
	failed(sound: string, err: unknown): void;
	/** How long the button keeps the sound's name after it lands. */
	revealMs: number;
}

export class QuickPlace {
	/** The button wearing a sound's name, from the tap until it has been read. */
	showing = $state.raw<{ place: string; name: string } | null>(null);

	private busy = false;
	/** Taps made while a sound loads: the last Place tapped, and how many times. */
	private queued: { place: string; steps: number } | null = null;
	private landed: { trackPath: string; sound: string; selectedBefore: string; at: number } | null = null;
	/** A sound that would not load: the next tap goes past it. */
	private failure: { place: string; sound: string } | null = null;
	private hideTimer: ReturnType<typeof setTimeout> | null = null;

	constructor(private deps: QuickPlaceDeps) {}

	tap(place: string): void {
		if (this.busy) {
			this.queued = { place, steps: this.queued?.place === place ? this.queued.steps + 1 : 1 };
			return;
		}
		const target = this.target();
		const sound = soundAfter(quickSoundsStore.sounds(place), this.held(place, target));
		if (sound) void this.load(place, sound, target);
		// The one sound it has is on the track already. A tap while the button
		// still wears its name is the second half of a double tap.
		else if (this.showing?.place !== place) this.deps.open(place);
	}

	destroy(): void {
		if (this.hideTimer !== null) clearTimeout(this.hideTimer);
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

	/** The sound a tap steps on from. */
	private held(place: string, target: string | null): string | null {
		if (this.failure?.place === place) return this.failure.sound;
		if (!target) return null;
		const l = this.justLanded();
		return l?.trackPath === target ? l.sound : v3Store.tracks.get(target)?.preset || null;
	}

	private async load(place: string, sound: Preset, target: string | null): Promise<void> {
		const selectedBefore = selectedTrackStore.selectedTrackPath;
		this.busy = true;
		this.show(place, sound.name);
		if (target) presetLandingStore.markPending(target, sound.name);
		try {
			const trackPath = await loadPresetWithVariant(sound, place, undefined, target ?? NEW_TRACK_TARGET);
			if (trackPath) this.landed = { trackPath, sound: sound.fullPath, selectedBefore, at: Date.now() };
			this.failure = null;
			this.hideTimer = setTimeout(() => (this.showing = null), this.deps.revealMs);
		} catch (err) {
			logger.error('Quick sound load failed', { component: 'quickPlace', sound: sound.fullPath, err: String(err) });
			this.failure = { place, sound: sound.fullPath };
			this.queued = null;
			this.showing = null;
			presetLandingStore.clear();
			this.deps.failed(sound.name, err);
		}
		this.busy = false;
		this.runQueued();
	}

	private runQueued(): void {
		const next = this.queued;
		this.queued = null;
		if (!next) return;
		const target = this.target();
		const sound = soundAfter(quickSoundsStore.sounds(next.place), this.held(next.place, target), next.steps);
		if (sound) void this.load(next.place, sound, target);
	}

	private show(place: string, name: string): void {
		if (this.hideTimer !== null) clearTimeout(this.hideTimer);
		this.hideTimer = null;
		this.showing = { place, name };
	}
}
