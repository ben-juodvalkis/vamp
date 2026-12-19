/**
 * Drum Synth's type and model table, against the device (ADR-574).
 *
 * The table names what a pad's `voice` rows are on each model, so a wrong
 * name is a knob with the wrong word under it. This reads the dump Live
 * itself produced (`docs/reference/instruments/dumps/Drum_Synth.json`,
 * `device_dump.js` on the rig's `80s Drum Synth Kit`, 2026-12-19): the
 * types and models in Live's order, every knob and switch a real
 * parameter of the right kind, and no device parameter left over.
 */

import { describe, it, expect } from 'vitest';
import DRUM_SYNTH from '../../../../../docs/reference/instruments/dumps/Drum_Synth.json';
import {
	DRUM_SYNTH_PITCH_RANGE,
	DRUM_SYNTH_TYPES,
	DRUM_SYNTH_TYPE_NAMES,
	DRUM_SYNTH_VOICE_KNOBS,
	drumSynthModel,
	drumSynthType
} from '$lib/services/drumVirtualMacros';

interface DumpParam {
	name: string;
	min: number;
	max: number;
	is_quantized: boolean;
	labels?: { value: number; label: string }[];
}

const PARAMS = new Map((DRUM_SYNTH.parameters as DumpParam[]).map((p) => [p.name, p]));
const optionNames = (name: string) => (PARAMS.get(name)?.labels ?? []).map((l) => l.label);

// What every model shares: the kit functions' parameters and the two choosers of what moves them.
const SHARED = [
	'Device On',
	'Sound Type',
	'Transpose',
	'Tune',
	'Decay',
	'Color',
	'Volume',
	'Vol Mod Src',
	'Vol Mod Amt',
	'Timbre Mod Src',
	'Timbre Mod Amt'
];

describe('drumSynthModels — the table is the device', () => {
	it("names Live's nine types in Live's order", () => {
		expect(DRUM_SYNTH_TYPE_NAMES).toEqual(optionNames('Sound Type'));
		expect(DRUM_SYNTH_TYPE_NAMES).toEqual(['Kick', 'Snare', 'Rim Shot', 'HiHat', 'Clap', 'Tom', 'Percussion', 'Cymbal', 'FX']);
	});

	it("names each type's models in the order of its own chooser", () => {
		for (const type of DRUM_SYNTH_TYPES) {
			expect(type.models.map((m) => m.name), type.name).toEqual(optionNames(type.modelParam));
		}
	});

	it('every knob is a continuous 0..1 parameter and every switch a quantized one with those options', () => {
		for (const type of DRUM_SYNTH_TYPES) {
			for (const model of type.models) {
				expect(model.knobs.length, model.name).toBeLessThanOrEqual(DRUM_SYNTH_VOICE_KNOBS);
				for (const knob of model.knobs) {
					const p = PARAMS.get(knob.param);
					expect(p, knob.param).toBeDefined();
					expect([p?.min, p?.max, p?.is_quantized], knob.param).toEqual([0, 1, false]);
				}
				if (model.mode) {
					expect(PARAMS.get(model.mode.param)?.is_quantized, model.mode.param).toBe(true);
					expect(model.mode.options, model.mode.param).toEqual(optionNames(model.mode.param));
				}
			}
		}
	});

	it('leaves no device parameter unaccounted for, and claims none twice', () => {
		const claimed = [
			...SHARED,
			...DRUM_SYNTH_TYPES.flatMap((t) => [
				t.modelParam,
				...t.models.flatMap((m) => [...m.knobs.map((k) => k.param), ...(m.mode ? [m.mode.param] : [])])
			])
		];
		expect(new Set(claimed).size).toBe(claimed.length);
		expect([...claimed].sort()).toEqual([...PARAMS.keys()].sort());
	});

	it("Transpose runs ±24 on the device, half the samplers' range", () => {
		const transpose = PARAMS.get('Transpose');
		expect([transpose?.min, transpose?.max]).toEqual([-DRUM_SYNTH_PITCH_RANGE, DRUM_SYNTH_PITCH_RANGE]);
	});
});

describe('drumSynthModels — reading a pad', () => {
	it("names a pad's model and its controls from the two index rows", () => {
		const kick90x = drumSynthModel(0, 1);
		expect(kick90x?.name).toBe('Kick 90x');
		expect(kick90x?.knobs.map((k) => k.label)).toEqual(['Attack', 'Bend']);
		expect(kick90x?.mode).toBeNull();

		const hat = drumSynthModel(3, 0);
		expect(hat?.name).toBe('HiHat TR');
		expect(hat?.mode).toEqual({ param: 'HiHat TR Type', label: 'Type', options: ['I', 'II'] });

		expect(drumSynthModel(6, 2)?.knobs.map((k) => k.label)).toEqual(['Attack', 'Bend', 'Time']); // Timpani, the one with three
		expect(drumSynthModel(7, 0)?.knobs).toEqual([]); // Cymbal TR owns nothing
	});

	it('answers null for a row not read yet, a pad that is not a Drum Synth, and an index past the list', () => {
		expect(drumSynthType(undefined)).toBeNull();
		expect(drumSynthType(null)).toBeNull();
		expect(drumSynthType(9)).toBeNull();
		expect(drumSynthModel(0, undefined)).toBeNull();
		expect(drumSynthModel(2, 2)).toBeNull(); // Rim Shot has two models
		expect(drumSynthModel(Number.NaN, 0)).toBeNull();
	});
});
