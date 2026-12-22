/**
 * Adding an effect to the chain: the one load path the chain's palette
 * chips (ADR-523) and the browser's Effect segment share. Onto the selected
 * track's chain (a held strip's while one is held), or the scoped pad's, with its view opened once Live
 * reports the device. A failure is said on the error banner, the one
 * surface that outlives a closed browser.
 *
 * An effect is either a preset file picked in a Place, or a `DEVICE_PRESETS`
 * type (`preset`), which loads as its tile does: a Live device inserted by
 * name (`native:<class>`, protocol 3.12.0, the user's own default for it
 * applying) or one of the user's effects found by name in their effects
 * folder (ADR-498, `effectSources`).
 */
import { addPresetToChain } from '$lib/services/deviceMoveService';
import { activeDrumRackScope } from '$lib/services/deviceViewRouter.svelte';
import { openViewWhenLanded } from '$lib/services/effectView.svelte';
import { trackHoldScope } from '$lib/stores/v6/trackHoldScope.svelte';
import { fxChainStore } from '$lib/stores/v6/fxChainStore.svelte';
import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
import { landingEffects } from '$lib/stores/v6/landingEffects.svelte';
import type { DeviceTypeKey } from '$lib/config/fxGridLayout';
import { v3Store } from '$lib/stores/v3/normalized.svelte';
import { v3ErrorBannerStore } from '$lib/stores/v6/v3ErrorBannerStore.svelte';
import { DEVICE_PRESETS, deviceLoadArgs } from '$lib/config/devicePresets';
import { effectSource } from '$lib/services/effectSources.svelte';
import { MIDI_EFFECT_KINDS, type ItemKind } from '$lib/utils/placeKinds';
import { setTrackName } from '$lib/services/trackCommands';
import { logger } from '$lib/utils/logger';

export interface ChainEffect {
	/** The preset's name, which Live gives the device it loads. */
	name: string;
	/** The file, or `default:<type>` for a `DEVICE_PRESETS` type. */
	fullPath: string;
	/** The Place it lives in and the path inside it (`placeArgs`), or ''. */
	source: string;
	rel: string;
	kind?: ItemKind;
	/** A `DEVICE_PRESETS` type, which says how it loads. */
	preset?: string;
}

/** A Live device inserted by name has no file: its class, else null. */
export function nativeClassOf(effect: Pick<ChainEffect, 'source'>): string | null {
	return effect.source.startsWith('native:') ? effect.source.slice('native:'.length) : null;
}

/**
 * Whether an effect can go on the track the chain shows (a held strip's, else
 * the selected one): a MIDI effect only on a MIDI track.
 */
export function fitsSelectedTrack(effect: Pick<ChainEffect, 'kind'>): boolean {
	if (!MIDI_EFFECT_KINDS.has(effect.kind ?? 'unknown')) return true;
	const held = trackHoldScope.primary;
	return held ? !!v3Store.tracks.get(held)?.hasMidiInput : selectedTrackStore.trackType === 'midi';
}

/**
 * Add an effect to the selected track's chain or the scoped pad's; its
 * view opens once Live reports the device.
 */
export async function addEffectToChain(effect: ChainEffect): Promise<void> {
	// A held strip's chain is the one on screen, so the effect goes there.
	const trackPath = trackHoldScope.primary ?? selectedTrackStore.selectedTrackPath;
	const pad = trackHoldScope.active ? null : activeDrumRackScope();
	// The pad's chain, else the track's.
	const target = pad?.padPath ?? '';
	if (!trackPath) return reportFailure(effect.name, new Error('No track selected'));
	if (!fitsSelectedTrack(effect)) return reportFailure(effect.name, new Error('A MIDI effect goes on a MIDI track'));
	// Not under a hold: opening the view appoints the device, which would
	// select the held track in Live.
	const cancelView = trackHoldScope.active ? () => {} : openViewWhenLanded({ trackPath, padPath: target, name: effect.name });
	let landing: string | null = null;
	try {
		// A type loads as its tile does: one of the user's effects from the
		// effects folder, by name (ADR-498); a Live device by name sends no file (3.12.0).
		const config = effect.preset ? DEVICE_PRESETS[effect.preset] : undefined;
		const found = config?.effect ? effectSource(config) : null;
		if (config?.effect && !found) throw new Error('Not in your effects folder');
		const { source, rel } = found ?? effect;
		const file = effect.preset ? (found?.presetPath || config?.presetPath || '') : nativeClassOf(effect) ? '' : effect.fullPath;
		// A type is a ghost cell in the chain at once, taking edits that land
		// with it (ADR-540); one record per load, so a second Reverb is its own.
		if (effect.preset && effect.preset !== 'sequencer' && config) {
			landing = landingEffects.start({ trackPath, target, type: effect.preset as DeviceTypeKey, loadKey: file || source });
			// The highlight moves to the ghost at once, as the hand will once
			// Live has it (a second on the rig): drawn only, nothing is sent.
			if (!trackHoldScope.active) fxChainStore.observeAppointed(landingEffects.ghostPath(target || trackPath, landing));
		}
		await addPresetToChain(trackPath, target, file, source, rel);
		renameForAmp(effect.preset, trackPath, target);
	} catch (err) {
		if (landing) landingEffects.cancel(landing);
		cancelView();
		logger.error('Effect load failed', { component: 'chainEffects', err });
		reportFailure(effect.name, err);
	}
}

/**
 * An effect by type onto a named track, whatever is selected: a sidebar audio
 * button's, whose track Live has only just made (ADR-578). Rejects when it is
 * one of the user's effects and their effects folder has no such file.
 */
export async function addTypeToTrack(trackPath: string, type: DeviceTypeKey): Promise<void> {
	const config = DEVICE_PRESETS[type];
	const found = config.effect ? effectSource(config) : null;
	if (config.effect && !found) throw new Error('Not in your effects folder');
	const [, , file, source = '', rel = ''] = deviceLoadArgs(trackPath, '', found ? { ...config, ...found } : config);
	const landing = landingEffects.start({ trackPath, target: '', type, loadKey: file || source });
	try {
		await addPresetToChain(trackPath, '', file, source, rel);
	} catch (err) {
		landingEffects.cancel(landing);
		throw err;
	}
}

/** The track name a Guitar or Bass chip gives an audio track. */
const AMP_TRACK_NAMES: Record<string, string> = { guitar: 'Guitar', bass: 'Bass' };

/**
 * A Guitar or Bass chip names its track for the instrument (the palette
 * tiles did, before the chain's chips replaced them): an audio track only,
 * so a MIDI track keeps its name, and never for a pad's chain.
 */
function renameForAmp(preset: string | undefined, trackPath: string, target: string): void {
	const name = preset ? AMP_TRACK_NAMES[preset] : undefined;
	if (!name || target) return;
	if (!isAudioTrack(trackPath)) return;
	setTrackName(trackPath, name);
}

function isAudioTrack(trackPath: string): boolean {
	if (trackPath === selectedTrackStore.selectedTrackPath) return selectedTrackStore.trackType === 'audio';
	const track = v3Store.tracks.get(trackPath);
	return !!track && !track.isFoldable && !track.hasMidiInput && !!track.hasAudioInput;
}

function reportFailure(what: string, err: unknown): void {
	v3ErrorBannerStore.show('preset-load-failed', what, err instanceof Error ? err.message : String(err));
}
