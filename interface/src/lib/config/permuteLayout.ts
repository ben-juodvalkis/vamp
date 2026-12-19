/**
 * Permute's pattern parameters, resolved by NAME.
 *
 * The thin Permute (permute ADR-020; `Vamp Devices/Permute/`) is
 * nothing but the 89 `live.*` pattern controls after Live's built-in
 * `Device On`. Their long names are the contract between the device and
 * both of its consumers — this UI and the surface's sequencer engine —
 * so the layout below is resolved by matching `ParamRecord.name` against
 * those names, and the positional table is only a fallback for a device
 * (or a fixture) whose records carry no names.
 *
 * Measured on the thin device (2026-09-07, Live 12.4.15b1); steps 9–16
 * appended after the other 22 by ADR-443 (2026-09-18), so every earlier
 * index held:
 *
 *   index  name          range        default
 *   0      Device On     0..1         1
 *   1..8   Mute 1..8     0..1         1   (1 = plays, 0 = muted)
 *   9      Mute Length   1..16        8   (1..8 before ADR-443)
 *   10     Mute Rate     0..7 enum    3   (ENUM_RATES order, 8 bar … 1/16)
 *   11..18 Pitch 1..8    0..1         0   (1 = +12 st while the step is on)
 *   19     Pitch Length  1..16        8
 *   20     Pitch Rate    0..7 enum    3
 *   21     Chance        0..1         1
 *   22     Temperature   0..1         0
 *   23..30 Mute 9..16    0..1         1
 *   31..38 Pitch 9..16   0..1         0
 *   39..54 Slice 1..16   1..16        its own number (ADR-567: the clip as it is)
 *   55     Slice Length  1..16        8
 *   56     Slice Rate    0..7 enum    6   (1/8)
 *   57     Slice Temperature 0..1     0   (ADR-568)
 *   58-73  Slice Octave 1..16    0/1      0   (ADR-570)
 *   74-89  Slice Ratchet 1..16   1..4     1   (ADR-573: times a step plays its slice)
 *
 * Both readers (`sequencerStore`, `useTinySequencer`) and the reset used
 * by the duplicate-track flow go through `resolvePermuteLayout`, so a
 * layout change on the device is a one-line change here at most, and
 * usually none.
 */

import type { ParamRecord } from '$lib/stores/v3/normalized.svelte';
import { DEVICE_PRESETS } from '$lib/config/devicePresets';

/** The subset of a `DeviceRecord` that says whether it is a Permute. */
export interface PermuteCandidate {
	className: string;
	name: string;
}

/**
 * The Permute among `records` — by class AND name, the load-bearing pair
 * the surface's engine discovers by too (`SequencerComponent.is_permute`).
 * One rule for the track's chain (`selectedTrackStore.sequencerByPath`),
 * the strip's thumbnail and, since ADR-435, a pad's chain.
 */
export function findPermute<T extends PermuteCandidate>(records: Iterable<T>): T | undefined {
	const name = DEVICE_PRESETS.sequencer.defaultName;
	const className = DEVICE_PRESETS.sequencer.expectedClassName;
	for (const device of records) {
		if (device.className === className && device.name === name) return device;
	}
	return undefined;
}

/** The device's cells per lane — the longest a pattern can be (ADR-443; eight until 2026-09-18). */
export const PERMUTE_MAX_STEPS = 16;

/** One pattern control of the device, by role. */
export type PermuteRole =
	| 'mute1' | 'mute2' | 'mute3' | 'mute4' | 'mute5' | 'mute6' | 'mute7' | 'mute8'
	| 'mute9' | 'mute10' | 'mute11' | 'mute12' | 'mute13' | 'mute14' | 'mute15' | 'mute16'
	| 'muteLength' | 'muteRate'
	| 'pitch1' | 'pitch2' | 'pitch3' | 'pitch4' | 'pitch5' | 'pitch6' | 'pitch7' | 'pitch8'
	| 'pitch9' | 'pitch10' | 'pitch11' | 'pitch12' | 'pitch13' | 'pitch14' | 'pitch15' | 'pitch16'
	| 'pitchLength' | 'pitchRate'
	| 'chance' | 'temperature'
	| 'slice1' | 'slice2' | 'slice3' | 'slice4' | 'slice5' | 'slice6' | 'slice7' | 'slice8'
	| 'slice9' | 'slice10' | 'slice11' | 'slice12' | 'slice13' | 'slice14' | 'slice15' | 'slice16'
	| 'sliceLength' | 'sliceRate' | 'sliceTemperature'
	| 'sliceOctave1' | 'sliceOctave2' | 'sliceOctave3' | 'sliceOctave4' | 'sliceOctave5' | 'sliceOctave6' | 'sliceOctave7' | 'sliceOctave8'
	| 'sliceOctave9' | 'sliceOctave10' | 'sliceOctave11' | 'sliceOctave12' | 'sliceOctave13' | 'sliceOctave14' | 'sliceOctave15' | 'sliceOctave16'
	| 'sliceRatchet1' | 'sliceRatchet2' | 'sliceRatchet3' | 'sliceRatchet4' | 'sliceRatchet5' | 'sliceRatchet6' | 'sliceRatchet7' | 'sliceRatchet8'
	| 'sliceRatchet9' | 'sliceRatchet10' | 'sliceRatchet11' | 'sliceRatchet12' | 'sliceRatchet13' | 'sliceRatchet14' | 'sliceRatchet15' | 'sliceRatchet16';

export const MUTE_STEP_ROLES = [
	'mute1', 'mute2', 'mute3', 'mute4', 'mute5', 'mute6', 'mute7', 'mute8',
	'mute9', 'mute10', 'mute11', 'mute12', 'mute13', 'mute14', 'mute15', 'mute16'
] as const satisfies readonly PermuteRole[];

export const PITCH_STEP_ROLES = [
	'pitch1', 'pitch2', 'pitch3', 'pitch4', 'pitch5', 'pitch6', 'pitch7', 'pitch8',
	'pitch9', 'pitch10', 'pitch11', 'pitch12', 'pitch13', 'pitch14', 'pitch15', 'pitch16'
] as const satisfies readonly PermuteRole[];

/** The shuffle lane (ADR-567): which slice of the clip each step plays, 1-based. */
export const SLICE_STEP_ROLES = [
	'slice1', 'slice2', 'slice3', 'slice4', 'slice5', 'slice6', 'slice7', 'slice8',
	'slice9', 'slice10', 'slice11', 'slice12', 'slice13', 'slice14', 'slice15', 'slice16'
] as const satisfies readonly PermuteRole[];

/** The shuffle lane's octave switches (ADR-570): whether each step plays an octave up. */
export const SLICE_OCTAVE_ROLES = [
	'sliceOctave1', 'sliceOctave2', 'sliceOctave3', 'sliceOctave4', 'sliceOctave5', 'sliceOctave6', 'sliceOctave7', 'sliceOctave8',
	'sliceOctave9', 'sliceOctave10', 'sliceOctave11', 'sliceOctave12', 'sliceOctave13', 'sliceOctave14', 'sliceOctave15', 'sliceOctave16'
] as const satisfies readonly PermuteRole[];

/** The shuffle lane's ratchets (ADR-573): how many times each step plays its slice, 1 to 4. */
export const SLICE_RATCHET_ROLES = [
	'sliceRatchet1', 'sliceRatchet2', 'sliceRatchet3', 'sliceRatchet4', 'sliceRatchet5', 'sliceRatchet6', 'sliceRatchet7', 'sliceRatchet8',
	'sliceRatchet9', 'sliceRatchet10', 'sliceRatchet11', 'sliceRatchet12', 'sliceRatchet13', 'sliceRatchet14', 'sliceRatchet15', 'sliceRatchet16'
] as const satisfies readonly PermuteRole[];

/** The most times a step may play its slice. */
export const MAX_RATCHET = 4;

/** The device's long parameter names, per role. The contract. */
export const PERMUTE_PARAM_NAMES: Readonly<Record<PermuteRole, string>> = {
	mute1: 'Mute 1', mute2: 'Mute 2', mute3: 'Mute 3', mute4: 'Mute 4',
	mute5: 'Mute 5', mute6: 'Mute 6', mute7: 'Mute 7', mute8: 'Mute 8',
	muteLength: 'Mute Length',
	muteRate: 'Mute Rate',
	pitch1: 'Pitch 1', pitch2: 'Pitch 2', pitch3: 'Pitch 3', pitch4: 'Pitch 4',
	pitch5: 'Pitch 5', pitch6: 'Pitch 6', pitch7: 'Pitch 7', pitch8: 'Pitch 8',
	pitchLength: 'Pitch Length',
	pitchRate: 'Pitch Rate',
	chance: 'Chance',
	temperature: 'Temperature',
	mute9: 'Mute 9', mute10: 'Mute 10', mute11: 'Mute 11', mute12: 'Mute 12',
	mute13: 'Mute 13', mute14: 'Mute 14', mute15: 'Mute 15', mute16: 'Mute 16',
	pitch9: 'Pitch 9', pitch10: 'Pitch 10', pitch11: 'Pitch 11', pitch12: 'Pitch 12',
	pitch13: 'Pitch 13', pitch14: 'Pitch 14', pitch15: 'Pitch 15', pitch16: 'Pitch 16',
	slice1: 'Slice 1', slice2: 'Slice 2', slice3: 'Slice 3', slice4: 'Slice 4', slice5: 'Slice 5', slice6: 'Slice 6', slice7: 'Slice 7', slice8: 'Slice 8', slice9: 'Slice 9', slice10: 'Slice 10', slice11: 'Slice 11', slice12: 'Slice 12', slice13: 'Slice 13', slice14: 'Slice 14', slice15: 'Slice 15', slice16: 'Slice 16',
	sliceLength: 'Slice Length',
	sliceRate: 'Slice Rate',
	sliceTemperature: 'Slice Temperature',
	sliceOctave1: 'Slice Octave 1', sliceOctave2: 'Slice Octave 2', sliceOctave3: 'Slice Octave 3', sliceOctave4: 'Slice Octave 4', sliceOctave5: 'Slice Octave 5', sliceOctave6: 'Slice Octave 6', sliceOctave7: 'Slice Octave 7', sliceOctave8: 'Slice Octave 8', sliceOctave9: 'Slice Octave 9', sliceOctave10: 'Slice Octave 10', sliceOctave11: 'Slice Octave 11', sliceOctave12: 'Slice Octave 12', sliceOctave13: 'Slice Octave 13', sliceOctave14: 'Slice Octave 14', sliceOctave15: 'Slice Octave 15', sliceOctave16: 'Slice Octave 16',
	sliceRatchet1: 'Slice Ratchet 1', sliceRatchet2: 'Slice Ratchet 2', sliceRatchet3: 'Slice Ratchet 3', sliceRatchet4: 'Slice Ratchet 4', sliceRatchet5: 'Slice Ratchet 5', sliceRatchet6: 'Slice Ratchet 6', sliceRatchet7: 'Slice Ratchet 7', sliceRatchet8: 'Slice Ratchet 8', sliceRatchet9: 'Slice Ratchet 9', sliceRatchet10: 'Slice Ratchet 10', sliceRatchet11: 'Slice Ratchet 11', sliceRatchet12: 'Slice Ratchet 12', sliceRatchet13: 'Slice Ratchet 13', sliceRatchet14: 'Slice Ratchet 14', sliceRatchet15: 'Slice Ratchet 15', sliceRatchet16: 'Slice Ratchet 16'
};

/**
 * Positional fallback (0-indexed `params/<i>`, matching the path grammar).
 * Used only for a role whose name is absent from the device's records.
 */
export const PERMUTE_PARAM_INDEX_FALLBACK: Readonly<Record<PermuteRole, number>> = {
	mute1: 1, mute2: 2, mute3: 3, mute4: 4, mute5: 5, mute6: 6, mute7: 7, mute8: 8,
	muteLength: 9,
	muteRate: 10,
	pitch1: 11, pitch2: 12, pitch3: 13, pitch4: 14, pitch5: 15, pitch6: 16, pitch7: 17, pitch8: 18,
	pitchLength: 19,
	pitchRate: 20,
	chance: 21,
	temperature: 22,
	mute9: 23, mute10: 24, mute11: 25, mute12: 26, mute13: 27, mute14: 28, mute15: 29, mute16: 30,
	pitch9: 31, pitch10: 32, pitch11: 33, pitch12: 34, pitch13: 35, pitch14: 36, pitch15: 37, pitch16: 38,
	slice1: 39, slice2: 40, slice3: 41, slice4: 42, slice5: 43, slice6: 44, slice7: 45, slice8: 46, slice9: 47, slice10: 48, slice11: 49, slice12: 50, slice13: 51, slice14: 52, slice15: 53, slice16: 54,
	sliceLength: 55,
	sliceRate: 56,
	sliceTemperature: 57,
	sliceOctave1: 58, sliceOctave2: 59, sliceOctave3: 60, sliceOctave4: 61, sliceOctave5: 62, sliceOctave6: 63, sliceOctave7: 64, sliceOctave8: 65, sliceOctave9: 66, sliceOctave10: 67, sliceOctave11: 68, sliceOctave12: 69, sliceOctave13: 70, sliceOctave14: 71, sliceOctave15: 72, sliceOctave16: 73,
	sliceRatchet1: 74, sliceRatchet2: 75, sliceRatchet3: 76, sliceRatchet4: 77, sliceRatchet5: 78, sliceRatchet6: 79, sliceRatchet7: 80, sliceRatchet8: 81, sliceRatchet9: 82, sliceRatchet10: 83, sliceRatchet11: 84, sliceRatchet12: 85, sliceRatchet13: 86, sliceRatchet14: 87, sliceRatchet15: 88, sliceRatchet16: 89
};

/** Device defaults, per role — what a freshly loaded device stores. */
export const PERMUTE_PARAM_DEFAULTS: Readonly<Record<PermuteRole, number>> = {
	mute1: 1, mute2: 1, mute3: 1, mute4: 1, mute5: 1, mute6: 1, mute7: 1, mute8: 1,
	muteLength: 8,
	muteRate: 3,
	pitch1: 0, pitch2: 0, pitch3: 0, pitch4: 0, pitch5: 0, pitch6: 0, pitch7: 0, pitch8: 0,
	pitchLength: 8,
	pitchRate: 3,
	chance: 1,
	temperature: 0,
	mute9: 1, mute10: 1, mute11: 1, mute12: 1, mute13: 1, mute14: 1, mute15: 1, mute16: 1,
	pitch9: 0, pitch10: 0, pitch11: 0, pitch12: 0, pitch13: 0, pitch14: 0, pitch15: 0, pitch16: 0,
	slice1: 1, slice2: 2, slice3: 3, slice4: 4, slice5: 5, slice6: 6, slice7: 7, slice8: 8, slice9: 9, slice10: 10, slice11: 11, slice12: 12, slice13: 13, slice14: 14, slice15: 15, slice16: 16,
	sliceLength: 8,
	sliceRate: 6,
	sliceTemperature: 0,
	sliceOctave1: 0, sliceOctave2: 0, sliceOctave3: 0, sliceOctave4: 0, sliceOctave5: 0, sliceOctave6: 0, sliceOctave7: 0, sliceOctave8: 0, sliceOctave9: 0, sliceOctave10: 0, sliceOctave11: 0, sliceOctave12: 0, sliceOctave13: 0, sliceOctave14: 0, sliceOctave15: 0, sliceOctave16: 0,
	sliceRatchet1: 1, sliceRatchet2: 1, sliceRatchet3: 1, sliceRatchet4: 1, sliceRatchet5: 1, sliceRatchet6: 1, sliceRatchet7: 1, sliceRatchet8: 1, sliceRatchet9: 1, sliceRatchet10: 1, sliceRatchet11: 1, sliceRatchet12: 1, sliceRatchet13: 1, sliceRatchet14: 1, sliceRatchet15: 1, sliceRatchet16: 1
};

export const PERMUTE_ROLES = Object.keys(PERMUTE_PARAM_NAMES) as PermuteRole[];

/** Role → paramPath for one device, plus how each role was resolved. */
export interface PermuteLayout {
	devicePath: string;
	paths: Readonly<Record<PermuteRole, string>>;
	/** Roles that fell back to the positional table (their name was absent). */
	positional: readonly PermuteRole[];
}

/** The subset of `DeviceRecord` the resolver reads — the record's own
 *  `params` map (`paramPath → ParamRecord`) or any iterable of records. */
export interface PermuteLayoutSource {
	devicePath: string;
	params:
		| ReadonlyMap<string, Pick<ParamRecord, 'paramPath' | 'name'>>
		| Iterable<Pick<ParamRecord, 'paramPath' | 'name'>>;
}

/**
 * Resolve every pattern control's paramPath on `device`.
 *
 * A role resolves to the first record whose `name` equals its long name;
 * otherwise to the positional fallback for that role. Name first, so the
 * layout survives an index shift; the fallback keeps the store working
 * against records that carry no names (older fixtures, minimal stubs).
 */
export function resolvePermuteLayout(device: PermuteLayoutSource): PermuteLayout {
	const byName = new Map<string, string>();
	const records = device.params instanceof Map ? device.params.values() : device.params;
	for (const p of records as Iterable<Pick<ParamRecord, 'paramPath' | 'name'>>) {
		if (p.name && !byName.has(p.name)) byName.set(p.name, p.paramPath);
	}
	const paths = {} as Record<PermuteRole, string>;
	const positional: PermuteRole[] = [];
	for (const role of PERMUTE_ROLES) {
		const named = byName.get(PERMUTE_PARAM_NAMES[role]);
		if (named !== undefined) {
			paths[role] = named;
		} else {
			paths[role] = `${device.devicePath}/params/${PERMUTE_PARAM_INDEX_FALLBACK[role]}`;
			positional.push(role);
		}
	}
	return { devicePath: device.devicePath, paths, positional };
}

/** Positional layout for a device path with no records in hand. */
export function positionalPermuteLayout(devicePath: string): PermuteLayout {
	return resolvePermuteLayout({ devicePath, params: [] });
}
