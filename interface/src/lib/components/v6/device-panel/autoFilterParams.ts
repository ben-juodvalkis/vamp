/**
 * Auto Filter (`AutoFilter2`), as the running Live reports it — dumped on
 * the rig 2026-10-25 (Live 12.4.15b7, the Disco Filter preset,
 * `node owner/probes/device_dump.js`). Shared by the grid tile, the central
 * view, the chain overview and the browser's preset tiles.
 *
 * Frequency is 0..1 on the LOM and Hz in a preset: Live's labels
 * (0 → 20.0 Hz, 0.25 → 112 Hz, 0.5 → 632 Hz, 0.75 → 3.56 kHz, 1 → 20.0 kHz)
 * are `20 · 1000^v`, and Disco Filter's saved 169.668594 Hz is the LOM's
 * 0.3095238 to seven digits. Resonance and Filter Type are the same number
 * in both.
 *
 * The pad follows the filter type (2026-11-29, Live 13.0b28, dumped again:
 * indices 1, 2 and 4 unchanged). It moves what Live's own XY display moves,
 * read off the panel through Accessibility in each of the ten types (the
 * display names its pair, e.g. "Filter Pitch, Filter Formant"): Frequency ×
 * Resonance, but DJ, whose one knob is Control, and Vowel, whose panel draws
 * neither Frequency nor Resonance, Pitch × Formant. The `.adv` names agree
 * (`Filter_DjControl`, `Filter_VowelPitch`, `Filter_VowelFormant`).
 */
import type { CurveType } from './FilterCurve.svelte';

/** LOM parameter indices (Live's names). */
export const AUTO_FILTER_PARAM = {
	frequency: 1, // Frequency, 0..1
	resonance: 2, // Resonance, 0..1
	type: 4, // Filter Type, 0..9, quantized
	control: 9, // Control, 0..1: -100 % .. 100 %, 0 % at 0.5 (DJ's one knob)
	pitch: 10, // Pitch, -36..36 st (Vowel's)
	formant: 11 // Formant, 0..1 (Vowel's)
} as const;

/** The filter types whose pad is not Frequency × Resonance (`AUTO_FILTER_TYPE_LABELS`). */
export const AUTO_FILTER_TYPE = { dj: 5, vowel: 9 } as const;

/** Pitch's span either side of 0 st, as the LOM reports it. */
export const AUTO_FILTER_PITCH_ST = 36;

/** The names an `.adv` saves them under. */
export const AUTO_FILTER_PRESET_NAMES = {
	frequency: 'Filter_Frequency', // Hz
	resonance: 'Filter_Resonance',
	type: 'Filter_Type',
	control: 'Filter_DjControl', // -1..1
	pitch: 'Filter_VowelPitch', // st, as the LOM
	formant: 'Filter_VowelFormant' // as the LOM
} as const;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** One axis of the pad: the parameter it moves, its 0..1 position from Live's raw value and back, and the raw value it rests at before the device answers. */
export interface AutoFilterAxis {
	index: number;
	toUnit(raw: number): number;
	fromUnit(t: number): number;
	rest: number;
}

const unitAxis = (index: number, rest: number): AutoFilterAxis => ({ index, toUnit: clamp01, fromUnit: clamp01, rest });
const AXES = {
	frequency: unitAxis(AUTO_FILTER_PARAM.frequency, 1),
	resonance: unitAxis(AUTO_FILTER_PARAM.resonance, 0),
	control: unitAxis(AUTO_FILTER_PARAM.control, 0.5),
	pitch: {
		index: AUTO_FILTER_PARAM.pitch,
		toUnit: (st: number) => clamp01((st + AUTO_FILTER_PITCH_ST) / (2 * AUTO_FILTER_PITCH_ST)),
		fromUnit: (t: number) => clamp01(t) * 2 * AUTO_FILTER_PITCH_ST - AUTO_FILTER_PITCH_ST,
		rest: 0
	},
	formant: unitAxis(AUTO_FILTER_PARAM.formant, 0)
} satisfies Record<string, AutoFilterAxis>;

/** The two parameters the pad moves in a filter type, as Live's own XY display does. */
export function autoFilterAxes(type: number): { x: AutoFilterAxis; y: AutoFilterAxis } {
	const t = Math.round(type);
	if (t === AUTO_FILTER_TYPE.dj) return { x: AXES.control, y: AXES.resonance };
	if (t === AUTO_FILTER_TYPE.vowel) return { x: AXES.pitch, y: AXES.formant };
	return { x: AXES.frequency, y: AXES.resonance };
}

/**
 * A preset's `Filter_DjControl` as the LOM's Control. The file saves it
 * -1..1: the default preset holds 0 where a fresh device's Control is 0.5
 * ("0.0 %"), as it does for the device's other two bipolar knobs (LFO
 * Morph, Env Amount). Read off the files, not a load (2026-11-29).
 */
export function djControlValue(saved: number): number {
	return clamp01((saved + 1) / 2);
}

/** Live's own Filter Type labels, by value (`str_for_value`). */
export const AUTO_FILTER_TYPE_LABELS = [
	'Low-pass',
	'High-pass',
	'Band-pass',
	'Notch',
	'Morph',
	'DJ',
	'Comb',
	'Resampling',
	'Notch+LP',
	'Vowel'
] as const;

/** The curve each type is drawn as: the nearest shape FilterCurve has. */
export const AUTO_FILTER_TYPE_CURVES: readonly CurveType[] = [
	'lowpass', // Low-pass
	'highpass', // High-pass
	'bandpass', // Band-pass
	'notch', // Notch
	'lowpass', // Morph (from low-pass)
	'lowpass', // DJ: low-pass to the left of 0 %, high-pass to the right (`autoFilterCurve`)
	'peak', // Comb
	'lowpass', // Resampling
	'notch', // Notch+LP
	'vowel' // Vowel: three formants riding Pitch, as Meld's Vowel and Analog's Formant draw
];

/** The curve a type is drawn as; DJ's follows its Control (the LOM's 0..1). */
export function autoFilterCurve(type: number, control = 0.5): CurveType {
	const t = Math.round(type);
	if (t === AUTO_FILTER_TYPE.dj) return control > 0.5 ? 'highpass' : 'lowpass';
	return AUTO_FILTER_TYPE_CURVES[t] ?? 'lowpass';
}

/**
 * The Hz the pad's X spans on the curve, where it is not the curve's own
 * 20 Hz..20 kHz: DJ's Control closes a low-pass from the middle to the left
 * and raises a high-pass from the middle to the right, so the middle draws
 * flat. A sketch: Live labels Control in percent only.
 */
export function autoFilterCurveRange(type: number, control = 0.5): readonly [number, number] | undefined {
	if (Math.round(type) !== AUTO_FILTER_TYPE.dj) return undefined;
	return control > 0.5 ? [0.02, 20_000] : [20, 20_000_000];
}

/** A frequency in Hz as the LOM's 0..1 (`20 · 1000^v`), clamped. */
export function frequencyToValue(hz: number): number {
	if (!(hz > 0)) return 0;
	return Math.min(1, Math.max(0, Math.log(hz / 20) / Math.log(1000)));
}

/** The LOM's 0..1 as Hz. */
export function valueToFrequency(v: number): number {
	return 20 * Math.pow(1000, v);
}

export interface AutoFilterValues {
	frequency: number;
	resonance: number;
	type: number;
}

/** A preset's saved values as LOM values, or null when it saves no frequency. */
export function autoFilterFromPreset(params: Record<string, number>): AutoFilterValues | null {
	const hz = params[AUTO_FILTER_PRESET_NAMES.frequency];
	if (hz === undefined) return null;
	return {
		frequency: frequencyToValue(hz),
		resonance: params[AUTO_FILTER_PRESET_NAMES.resonance] ?? 0,
		type: params[AUTO_FILTER_PRESET_NAMES.type] ?? 0
	};
}
