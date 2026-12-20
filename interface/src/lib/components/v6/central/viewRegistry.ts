/**
 * Central View Registry
 *
 * Centralized registry for all central display view components with lazy loading.
 * This replaces the large switch statement and manual imports in CentralDisplay.svelte.
 *
 * Benefits:
 * - Reduced initial bundle size (components loaded on demand)
 * - Easier extensibility (add new views by updating registry)
 * - Type-safe view resolution
 * - Cleaner, more maintainable code
 */

import type { CentralViewType } from '$lib/stores/v6/centralDisplayStore.svelte';
import type { Component } from 'svelte';
import { logger } from '$lib/utils/logger';

/**
 * Type for a lazy-loaded Svelte component
 *
 * Using Component<any> because central views have heterogeneous prop requirements:
 * - Effect views (arpeggiator, echo, etc.) are SELF-CONTAINED - they query their
 *   own slot state from selectedTrackStore and take NO props
 * - Instrument views (omnisphere, drumrack, etc.) RECEIVE PROPS from CentralDisplay
 *   for preset info, browser state, etc.
 *
 * This trade-off allows a unified registry while supporting both patterns.
 * The alternative would be separate registries with different type signatures.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type LazyComponent = () => Promise<{ default: Component<any> }>;

/**
 * Registry structure for device-specific views
 */
interface DeviceViewRegistry {
	[subType: string]: LazyComponent;
}

/**
 * Registry structure for instrument-specific views
 */
interface InstrumentViewRegistry {
	[subType: string]: LazyComponent;
}

/**
 * Main view registry structure
 */
interface ViewRegistry {
	device: DeviceViewRegistry;
	instrument: InstrumentViewRegistry;
	default: LazyComponent;
	system: LazyComponent;
	clip: LazyComponent;
	permute: LazyComponent;
	shuffle: LazyComponent;
	groove: LazyComponent;
}

/**
 * Central view component registry
 *
 * Each entry is a lazy-loaded component that will only be fetched
 * when the corresponding view is first displayed.
 */
export const CENTRAL_VIEW_REGISTRY: ViewRegistry = {
	// Device views - organized alphabetically for maintainability.
	// One view per device type (2026-10-26): the FX chain overview opens
	// the view registered under a device's DEVICE_PRESETS key, so a view
	// draws its own device and no other. A key with no entry opens the
	// chain's generic view ('chain-device').
	device: {
		'arpeggiator': () => import('./views/ArpeggiatorCentralView.svelte'),
		'autoPanTremolo': () => import('./views/AutoPanTremoloCentralView.svelte'), // Live 12's Auto Pan-Tremolo
		'audio-effect-rack': () => import('./views/AudioEffectRackCentralView.svelte'),
		'bass': () => import('./views/BassCentralView.svelte'),
		// The chain overview's view for a device with no view of its own.
		'chain-device': () => import('./views/ChainDeviceCentralView.svelte'),
		'chance': () => import('./views/ChanceCentralView.svelte'),
		'chord': () => import('./views/ChordCentralView.svelte'),
		'chorus': () => import('./views/ChorusCentralView.svelte'),
		'comb': () => import('./views/CombCentralView.svelte'),
		'compressor': () => import('./views/CompressorCentralView.svelte'),
		'delay': () => import('./views/DelayCentralView.svelte'),
		'drum': () => import('./views/DrumBussCentralView.svelte'), // the Drum Buss (ADR-431)
		'echo': () => import('./views/EchoCentralView.svelte'),
		'eq': () => import('./views/EQCentralView.svelte'),
		'eq8': () => import('./views/EQEightCentralView.svelte'),
		'filter': () => import('./views/AutoFilterCentralView.svelte'),
		'gate': () => import('./views/GateCentralView.svelte'),
		'glitchLoop': () => import('./views/GlitchCentralView.svelte'),
		'guitar': () => import('./views/GuitarCentralView.svelte'), // the Guitar rack (Gtr tile)
		'limiter': () => import('./views/LimiterCentralView.svelte'),
		'octave': () => import('./views/PitchCentralView.svelte'), // the Pitch slider's view
		'ott': () => import('./views/MultibandCentralView.svelte'), // Multiband Dynamics
		'pedal': () => import('./views/PedalCentralView.svelte'),
		'phaser': () => import('./views/PhaserCentralView.svelte'),
		'pitchHack': () => import('./views/ReverseCentralView.svelte'), // Pitch Hack, titled Reverse
		'random': () => import('./views/RandomCentralView.svelte'), // the Rand Oct tile
		'redux': () => import('./views/ReduxCentralView.svelte'),
		'grainDelay': () => import('./views/GrainDelayCentralView.svelte'),
		'reverb': () => import('./views/ReverbCentralView.svelte'),
		'roar': () => import('./views/RoarCentralView.svelte'), // Roar (ADR-515)
		'saturator': () => import('./views/SaturatorCentralView.svelte'), // the Drive tile
		'shifter': () => import('./views/ShifterCentralView.svelte'),
		'smudge': () => import('./views/BlurCentralView.svelte'), // Blur
		'squash': () => import('./views/GlueCentralView.svelte'), // the Glue Compressor (the Squash tile)
		'toneShaper': () => import('./views/ToneShaperCentralView.svelte'),
		'tremolo': () => import('./views/AutoPanCentralView.svelte'), // Auto Pan Legacy in the Tremolo slot
		'utility': () => import('./views/UtilityCentralView.svelte'), // the Gain tile
		'variation': () => import('./views/VariationCentralView.svelte'), // the Stutter slider (Beat Repeat)
		'velocity': () => import('./views/VelocityCentralView.svelte'),
		'wah': () => import('./views/WahCentralView.svelte'),
	},

	// Instrument views - organized alphabetically
	instrument: {
		'analog': () => import('./views/AnalogCentralView.svelte'),
		'collision': () => import('./views/CollisionCentralView.svelte'),
		'drift': () => import('./views/DriftCentralView.svelte'),
		// One entry for every DrumGroupDevice (ADR-428, Milestone 1b). The view
		// picks its own mode from the surface's `vm.members` census: the
		// virtual-macro controls for native pads, the macro grid
		// (`views/DrumRackMacroGrid.svelte`, mounted by the view rather than
		// through this registry) for plugin-hosted pads. The retired
		// 'drumrack-komplete-kontrol' subtype falls through to `default`
		// like any other unknown subtype.
		'drumrack': () => import('./views/DrumRackCentralView.svelte'),
		// One Drum Synth on a track; a kit of them is 'drumrack'.
		'drumsynth': () => import('./views/DrumSynthCentralView.svelte'),
		'electric': () => import('./views/ElectricCentralView.svelte'),
		'instrument-rack': () => import('./views/InstrumentRackCentralView.svelte'),
		'instrument-rack-pattern': () => import('./views/InstrumentRackPatternCentralView.svelte'),
		'komplete-kontrol': () => import('./views/KompleteKontrolCentralView.svelte'),
		'meld': () => import('./views/MeldCentralView.svelte'),
		'omnisphere': () => import('./views/OmnisphereCentralView.svelte'),
		'operator': () => import('./views/OperatorCentralView.svelte'),
		'sampler': () => import('./views/SamplerCentralView.svelte'),
		'simpler': () => import('./views/SimplerCentralView.svelte'),
		'wavetable': () => import('./views/WavetableCentralView.svelte'),
	},

	// Top-level views (not categorized by subType)
	default: () => import('./views/DefaultCentralView.svelte'),
	system: () => import('./views/SystemCentralView.svelte'),
	clip: () => import('./views/ClipCentralView.svelte'),
	permute: () => import('./views/PermuteCentralView.svelte'),
	// The playing clip's slices re-ordered (ADR-567): from the Permute view's
	// Shuffle button, or a second tap on the strip's Permute section.
	shuffle: () => import('./views/ShuffleCentralView.svelte'),
	// Opened by touching Q in the right sidebar (2026-09-29): the ticked
	// grooves as tiles, and the focused clip's Random, Velocity and Amount.
	groove: () => import('./views/GrooveCentralView.svelte'),
};

/**
 * Resolve a view component from the registry
 *
 * @param type - The view type (e.g., 'device', 'instrument', 'default')
 * @param subType - Optional subtype for categorized views (e.g., 'autofilter', 'drumrack')
 * @returns A lazy-loaded component promise or null if not found
 */
export function resolveViewComponent(
	type: CentralViewType,
	subType?: string
): LazyComponent | null {
	// Handle categorized views (device, instrument)
	if (type === 'device' || type === 'instrument') {
		if (!subType) {
			// No subtype provided - return default fallback.
			//
			// This branch used to send instruments to the DrumRack view, the
			// same defect the subtype-not-found branch below carried: those
			// pads write params 1,2,3,4,9,10,11, so they land on whatever
			// happens to sit at those indices on the real device. The fix for
			// that (audit item 5) corrected only the other branch and left
			// this copy behind. Currently unreachable from the app -
			// `identifyInstrumentType` bottoms out at 'plugin'/'unknown',
			// never at empty - but `subType` is optional in this function's
			// own signature, so the guard belongs here too.
			return CENTRAL_VIEW_REGISTRY.default;
		}

		const categoryRegistry = CENTRAL_VIEW_REGISTRY[type];
		const component = categoryRegistry[subType];

		if (component) {
			return component;
		}

		// Subtype not found - return default fallback.
		//
		// Both branches return `default`. Instruments used to fall through
		// to the DrumRack view, whose pads write params 1,2,3,4,9,10,11 —
		// so selecting an Analog synth or any third-party plugin showed
		// drum-rack macro controls that wrote into whatever parameters
		// happened to sit at those indices on the real device.
		logger.warn(`Unknown ${type} subType: ${subType}, falling back to default`, { component: 'viewRegistry' });
		return CENTRAL_VIEW_REGISTRY.default;
	}

	// Handle top-level views (default, system, clip, permute, shuffle, groove)
	if (type === 'default' || type === 'system' || type === 'clip' || type === 'permute' || type === 'shuffle' || type === 'groove') {
		return CENTRAL_VIEW_REGISTRY[type];
	}

	// Unknown view type - return default
	logger.warn(`Unknown view type: ${type}, falling back to default`, { component: 'viewRegistry' });
	return CENTRAL_VIEW_REGISTRY.default;
}

/**
 * The views that draw a face of their own at full screen (ADR-512, ADR-515):
 * only these, and the clip view (ADR-525), offer the full-screen icon. Every other view
 * expanded was itself blown up, which bought nothing a board does.
 */
const FULL_SCREEN_BOARDS: Partial<Record<CentralViewType, ReadonlySet<string>>> = {
	device: new Set(['ott', 'roar']),
	instrument: new Set(['analog', 'collision', 'drift', 'electric', 'meld', 'omnisphere', 'operator', 'sampler', 'simpler', 'wavetable']),
};

/**
 * Top-level views that expand as themselves (ADR-525): the clip view, whose
 * editor and controls use the extra room as it comes.
 */
const FULL_SCREEN_VIEWS: ReadonlySet<CentralViewType> = new Set(['clip']);

export function hasFullScreenBoard(type: CentralViewType, subType?: string): boolean {
	if (FULL_SCREEN_VIEWS.has(type)) return true;
	return !!subType && !!FULL_SCREEN_BOARDS[type]?.has(subType);
}

/**
 * Get all registered device subtypes
 */
export function getRegisteredDeviceTypes(): string[] {
	return Object.keys(CENTRAL_VIEW_REGISTRY.device);
}

/**
 * Get all registered instrument subtypes
 */
export function getRegisteredInstrumentTypes(): string[] {
	return Object.keys(CENTRAL_VIEW_REGISTRY.instrument);
}

/**
 * Check if a specific view is registered
 */
export function isViewRegistered(type: CentralViewType, subType?: string): boolean {
	if (type === 'device' || type === 'instrument') {
		if (!subType) return false;
		return subType in CENTRAL_VIEW_REGISTRY[type];
	}

	return type in CENTRAL_VIEW_REGISTRY;
}
