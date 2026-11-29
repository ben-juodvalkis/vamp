import { describe, expect, it } from 'vitest';
import {
	AUTO_FILTER_PARAM,
	AUTO_FILTER_TYPE_LABELS,
	autoFilterAxes,
	autoFilterCurve,
	autoFilterCurveRange,
	autoFilterFromPreset,
	djControlValue,
	frequencyToValue,
	valueToFrequency
} from '$lib/components/v6/device-panel/autoFilterParams';
import { hzToCurveX } from '$lib/utils/instrumentFilterCurves';

// Live's own words, from `device_dump.js` on the rig's Auto Filter (2026-10-25).
describe('Auto Filter, as Live reports it', () => {
	it('names the filter types as Live does', () => {
		expect(AUTO_FILTER_TYPE_LABELS).toEqual([
			'Low-pass', 'High-pass', 'Band-pass', 'Notch', 'Morph', 'DJ', 'Comb', 'Resampling', 'Notch+LP', 'Vowel'
		]);
	});

	it('maps Hz to the LOM value through Live labels (0 → 20 Hz, 0.5 → 632 Hz, 1 → 20 kHz)', () => {
		expect(valueToFrequency(0)).toBeCloseTo(20, 6);
		expect(valueToFrequency(0.25)).toBeCloseTo(112, 0);
		expect(valueToFrequency(0.5)).toBeCloseTo(632, 0);
		expect(valueToFrequency(0.75)).toBeCloseTo(3557, 0);
		expect(valueToFrequency(1)).toBeCloseTo(20000, 3);
	});

	it("reads Disco Filter's saved values as the LOM reads them once it is loaded", () => {
		// The .adv: Filter_Frequency 169.668594, Filter_Resonance 0.4453125, Filter_Type 2.
		// Loaded, Live reported Frequency 0.3095238208770752 ("170 Hz"), Resonance 0.4453125, Type 2.
		const v = autoFilterFromPreset({ Filter_Frequency: 169.668594, Filter_Resonance: 0.4453125, Filter_Type: 2 });
		expect(v?.frequency).toBeCloseTo(0.3095238208770752, 6);
		expect(v?.resonance).toBe(0.4453125);
		expect(v?.type).toBe(2);
	});

	it('clamps and refuses what is not a frequency', () => {
		expect(frequencyToValue(5)).toBe(0);
		expect(frequencyToValue(40000)).toBe(1);
		expect(autoFilterFromPreset({ Filter_Resonance: 0.5 })).toBeNull();
	});

	it('draws Comb as a comb and Vowel as its formants', () => {
		expect(autoFilterCurve(6)).toBe('peak');
		expect(autoFilterCurve(9)).toBe('vowel');
		expect(autoFilterCurve(8)).toBe('notch');
	});
});

// Live 13.0b28 on the rig (2026-11-29): `device_dump.js` for the names and
// ranges, and the pair Live's own XY display names in each filter type,
// read off the panel through Accessibility ("Filter Frequency, Filter
// Resonance", "Filter Control, Filter Resonance", "Filter Pitch, Filter Formant").
describe("Auto Filter's pad follows the filter type, as Live's XY display does", () => {
	it('finds Control, Pitch and Formant where Live lists them', () => {
		expect(AUTO_FILTER_PARAM).toMatchObject({ control: 9, pitch: 10, formant: 11 });
	});

	it('moves Frequency × Resonance in every type but DJ and Vowel', () => {
		const pairs = AUTO_FILTER_TYPE_LABELS.map((_, t) => {
			const { x, y } = autoFilterAxes(t);
			return [x.index, y.index];
		});
		expect(pairs).toEqual([
			[1, 2], // Low-pass
			[1, 2], // High-pass
			[1, 2], // Band-pass
			[1, 2], // Notch
			[1, 2], // Morph
			[9, 2], // DJ: Control × Resonance
			[1, 2], // Comb
			[1, 2], // Resampling
			[1, 2], // Notch+LP
			[10, 11] // Vowel: Pitch × Formant
		]);
	});

	it('spans Pitch -36..36 st across the pad, 0 st at its middle', () => {
		const { x } = autoFilterAxes(9);
		expect(x.toUnit(-36)).toBe(0);
		expect(x.toUnit(x.rest)).toBe(0.5);
		expect(x.toUnit(36)).toBe(1);
		expect(x.fromUnit(0.75)).toBe(18);
		expect(x.fromUnit(2)).toBe(36);
	});

	it('rests DJ at 0 % (0.5) and Vowel at 0 st and no Formant', () => {
		expect(autoFilterAxes(5).x.rest).toBe(0.5);
		expect(autoFilterAxes(9).y.rest).toBe(0);
	});

	it("reads a preset's DJ Control, saved -1..1, as the LOM's 0..1", () => {
		expect(djControlValue(0)).toBe(0.5); // the default preset's 0, a fresh device's 0 %
		expect(djControlValue(0.2857142687)).toBeCloseTo(0.6428571, 6); // Disco Filter
		expect(djControlValue(-1)).toBe(0);
		expect(djControlValue(3)).toBe(1);
	});

	it('draws DJ a low-pass to the left of 0 % and a high-pass to the right, flat at the middle', () => {
		expect(autoFilterCurve(5, 0.3)).toBe('lowpass');
		expect(autoFilterCurve(5, 0.5)).toBe('lowpass');
		expect(autoFilterCurve(5, 0.7)).toBe('highpass');
		const at = (control: number, x: number) => {
			const [lo, hi] = autoFilterCurveRange(5, control)!;
			return hzToCurveX(lo * Math.pow(hi / lo, x));
		};
		expect(at(0.5, 0)).toBeCloseTo(0, 9); // closed
		expect(at(0.5, 0.5)).toBeCloseTo(1, 9); // the low-pass at the top: flat
		expect(at(0.7, 0.5)).toBeCloseTo(0, 9); // the high-pass at the floor: flat
		expect(at(0.7, 1)).toBeCloseTo(1, 9); // closed
		expect(autoFilterCurveRange(0, 0.7)).toBeUndefined();
	});
});
