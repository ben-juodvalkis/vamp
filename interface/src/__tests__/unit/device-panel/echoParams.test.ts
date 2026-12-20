/**
 * Echo's parameter map. The readout strings below were sampled from the
 * running device with `str_for_value` (an Echo on Shaker, Live 12.4.15b2,
 * 2026-09-14) — they are Live's, not a guess at Live's.
 */
import { describe, it, expect } from 'vitest';
import { controlFor } from '$lib/components/v6/device-panel/deviceControls';
import {
	ECHO,
	ECHO_LFO,
	compensatedOutput,
	inputGainDb,
	outputGainDb,
	outputGainFor,
	lfoFreqLabel,
	lfoRateLabel,
	lfoRateT,
	lfoRateWrite
} from '$lib/components/v6/device-panel/echoParams';

describe('Echo LFO rate', () => {
	it("prints LFO Freq exactly as Live does", () => {
		const measured: [number, string][] = [
			[0, '0.01 Hz'],
			[0.2, '0.05 Hz'],
			[0.3, '0.12 Hz'],
			[0.4, '0.28 Hz'],
			[0.5, '0.63 Hz'],
			[0.6, '1.45 Hz'],
			[0.7, '3.32 Hz'],
			[0.8, '7.61 Hz'],
			[0.9, '17.5 Hz'],
			[1, '40.0 Hz']
		];
		for (const [v, s] of measured) expect(lfoFreqLabel(v)).toBe(s);
	});

	it('names the synced steps as Live does, slowest first', () => {
		expect(lfoRateLabel(true, undefined, 0)).toBe('8');
		expect(lfoRateLabel(true, undefined, 6)).toBe('1');
		expect(lfoRateLabel(true, undefined, 11)).toBe('5/16');
		expect(lfoRateLabel(true, undefined, 17)).toBe('1/16');
		expect(lfoRateLabel(true, undefined, 21)).toBe('1/64');
	});

	it('writes only the rate LFO Sync makes audible', () => {
		expect(lfoRateWrite(true, 1)).toEqual([ECHO_LFO.synced, 21]);
		expect(lfoRateWrite(true, 0.5)).toEqual([ECHO_LFO.synced, 11]);
		expect(lfoRateWrite(false, 0.5)).toEqual([ECHO_LFO.freq, 0.5]);
	});

	it('reads its position back from the same rate', () => {
		expect(lfoRateT(true, 0.9, 21)).toBe(1);
		expect(lfoRateT(false, 0.25, 21)).toBe(0.25);
	});
});

describe('Echo time', () => {
	it('writes both time controls: the tile 4..1 sixteenths (long to short, as free time), the view 1..16, free time 1 -> 0', () => {
		expect(ECHO.timeWrites(0)).toEqual([[ECHO.sixteenths, 4], [ECHO.time, 1]]);
		expect(ECHO.timeWrites(1)).toEqual([[ECHO.sixteenths, 1], [ECHO.time, 0]]);
		// The tile draws where it wrote: 1/4 at the left, 1/16 at the right.
		expect(ECHO.timeTFrom(true, 4, undefined)).toBe(0);
		expect(ECHO.timeTFrom(true, 1, undefined)).toBe(1);
		expect(ECHO.timeWrites(1, true)).toEqual([[ECHO.sixteenths, 16], [ECHO.time, 0]]);
	});

	it("the tile's Y moves feedback 0..1 and mix at half", () => {
		expect(ECHO.feedbackMixWrites(1)).toEqual([[ECHO.feedback, 1], [ECHO.mix, 0.5]]);
	});
});

describe('Echo pad', () => {
	const read = (values: Record<number, number>) => {
		const control = controlFor('echo');
		if (control?.kind !== 'xy') throw new Error('Echo is an XY');
		return control.read((ref) => values[ref as number]);
	};

	it('rests at the middle of X until there is a time to read', () => {
		expect(read({})).toEqual({ x: 0.5, y: 0 });
	});

	it('reads a live Echo, its longest time still at the left edge', () => {
		expect(read({ 1: 1, 4: 4, 16: 0.3 })).toEqual({ x: 0, y: 0.3 });
		expect(read({ 1: 0, 2: 0 }).x).toBe(1);
	});
});

describe('Input / Output gain link', () => {
	// Live's labels, sampled 2026-10-02 on 12.4.15b5.
	it('reads Input and Output in dB as Live does', () => {
		for (const [v, db] of [[0, -40], [0.25, -20], [0.5, 0], [0.611111, 8.9], [1, 40]]) {
			expect(inputGainDb(v)).toBeCloseTo(db, 0);
		}
		for (const [v, db] of [[0.005, -80], [0.05, -40], [0.25, -12], [0.3, -8.9], [0.5, 0], [0.75, 7.0], [1, 12]]) {
			expect(outputGainDb(v)).toBeCloseTo(db, 0);
		}
		expect(outputGainDb(0)).toBe(-Infinity);
	});

	it('moves Output down by the dB Input goes up, from where Output stood', () => {
		// Input 0 dB → +10 dB; Output from +4.6 dB (0.65) → -5.4 dB.
		const out = compensatedOutput(0.65, 0.5, 0.625);
		expect(outputGainDb(out)).toBeCloseTo(outputGainDb(0.65) - 10, 6);
	});

	it('pins at a rail and comes back to where Output began', () => {
		expect(compensatedOutput(0.9, 0.5, 0)).toBe(1);
		expect(compensatedOutput(0.9, 0.5, 0.5)).toBeCloseTo(0.9, 9);
		expect(outputGainFor(-Infinity)).toBe(0);
		expect(compensatedOutput(0, 0.5, 0)).toBe(0);
	});
});
