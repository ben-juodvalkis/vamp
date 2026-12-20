/**
 * Drum Synth's list of sounds, against the device (ADR-575).
 *
 * A pad's `sound` row is a place in this list and the surface sets Live's
 * two choosers from its own copy, so a name out of order is a button that
 * loads another drum. This reads the dump Live itself produced
 * (`docs/reference/instruments/dumps/Drum_Synth.json`, `device_dump.js` on
 * the rig's `80s Drum Synth Kit`, 2026-12-19) and the surface's table.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import DRUM_SYNTH from '../../../../../docs/reference/instruments/dumps/Drum_Synth.json';
import {
	DRUM_SYNTH_PITCH_RANGE,
	DRUM_SYNTH_SOUNDS,
	DRUM_SYNTH_TUNE_MODELS,
	DRUM_SYNTH_TYPES,
	DRUM_SYNTH_VOICES,
	drumSynthPitchParam,
	drumSynthSound,
	drumSynthSoundIndex,
	drumSynthStepper,
	drumSynthTune,
	drumSynthVoice,
	firstDrumSynthSound,
	nextDrumSynthModel,
	nextDrumSynthType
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

describe('drumSynthModels — the list is the device', () => {
	it("names Live's nine types, and each type's models, in Live's order", () => {
		expect(DRUM_SYNTH_TYPES.map((t) => t.name)).toEqual(optionNames('Sound Type'));
		for (const type of DRUM_SYNTH_TYPES) {
			expect(type.models.map((m) => m.name), type.name).toEqual(optionNames(type.modelParam));
		}
	});

	it('leaves no chooser out, and counts 25 sounds', () => {
		const choosers = [...PARAMS.keys()].filter((name) => name.endsWith(' Model'));
		expect(DRUM_SYNTH_TYPES.map((t) => t.modelParam).sort()).toEqual(choosers.sort());
		expect(DRUM_SYNTH_SOUNDS).toHaveLength(25);
	});

	it("is the surface's table, in the same order", () => {
		const table = readFileSync(resolve(process.cwd(), '../surface/components/drum_synth_models.py'), 'utf8');
		const rows = [...table.matchAll(/^ {4}\("([^"]+)", "([^"]+ Model)", \(([^)]*)\)\),$/gm)];
		expect(
			rows.map(([, name, modelParam, models]) => ({ name, modelParam, models: [...models.matchAll(/"([^"]+)"/g)].map((m) => m[1]) }))
		).toEqual(DRUM_SYNTH_TYPES.map((t) => ({ name: t.name, modelParam: t.modelParam, models: t.models.map((m) => m.name) })));
	});

	it("pitches the surface's eleven models by Tune and the rest by Transpose", () => {
		const table = readFileSync(resolve(process.cwd(), '../surface/components/drum_synth_models.py'), 'utf8');
		const listed = /TUNE_MODELS = frozenset\(\(([^)]*)\)\)/.exec(table)?.[1] ?? '';
		expect([...listed.matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort()).toEqual([...DRUM_SYNTH_TUNE_MODELS].sort());
		const byTune = DRUM_SYNTH_SOUNDS.filter((s) => drumSynthPitchParam(s) === 'Tune');
		expect(byTune).toHaveLength(11);
		expect(drumSynthPitchParam(null)).toBe('Transpose');
	});

	it("Transpose runs ±24 on the device, half the samplers' range", () => {
		const transpose = PARAMS.get('Transpose');
		expect([transpose?.min, transpose?.max]).toEqual([-DRUM_SYNTH_PITCH_RANGE, DRUM_SYNTH_PITCH_RANGE]);
	});
});

describe('drumSynthModels — what each sound has to itself', () => {
	it('lists a parameter of the device for every knob and switch, at its range', () => {
		expect(Object.keys(DRUM_SYNTH_VOICES)).toEqual(DRUM_SYNTH_SOUNDS.map((s) => s.name));
		for (const [model, { knobs, mode }] of Object.entries(DRUM_SYNTH_VOICES)) {
			expect(knobs.length, model).toBeLessThanOrEqual(3);
			for (const { param, bipolar } of knobs) {
				const live = PARAMS.get(param);
				expect([live?.min, live?.max, live?.is_quantized], param).toEqual([0, 1, false]);
				// Live says -100 % at the bottom of a knob that is centred.
				expect(optionNames(param)[0] === '-100 %', param).toBe(bipolar ?? false);
			}
			if (mode) expect(mode.options, model).toEqual(optionNames(mode.param));
		}
	});

	it("is the surface's table, knob for knob: a pad's rows count through it", () => {
		const table = readFileSync(resolve(process.cwd(), '../surface/components/drum_synth_models.py'), 'utf8');
		const rows = [...table.matchAll(/^ {4}"([^"]+)": \(\(([^)]*)\), (None|"[^"]+")\),$/gm)];
		expect(
			rows.map(([, model, knobs, mode]) => [model, [...knobs.matchAll(/"([^"]+)"/g)].map((m) => m[1]), mode === 'None' ? null : mode.slice(1, -1)])
		).toEqual(Object.entries(DRUM_SYNTH_VOICES).map(([model, v]) => [model, v.knobs.map((k) => k.param), v.mode?.param ?? null]));
	});

	it('answers null for a sound with nothing of its own, and for no sound', () => {
		const bare = DRUM_SYNTH_SOUNDS.filter((s) => drumSynthVoice(s) === null).map((s) => s.name);
		expect(bare).toEqual(['Rim TR', 'Cymbal TR', 'Cymbal RH']);
		expect(drumSynthVoice(null)).toBeNull();
	});
});

describe('drumSynthModels — a Tune between two steps', () => {
	it('keeps its distance through the end of the travel and back', () => {
		const tune = drumSynthTune();
		let at = 0.6722; // 8.27
		for (const semitones of [10, 24, -24, 8]) at = tune('a', semitones, Math.fround(at));
		expect(at).toBeCloseTo(0.6722, 6);
	});

	it('takes a new distance from a Tune turned in Live, and none from one a sound ignores', () => {
		const tune = drumSynthTune();
		tune('a', 10, 0.6722);
		expect(tune('a', 2, 0.5044)).toBeCloseTo(0.5044 + 2 / 48, 6);
		expect(tune('a', 3, null)).toBeCloseTo(0.5044 + 3 / 48, 6); // a sound on Transpose, stepped through
		expect(tune('b', 3, null)).toBeCloseTo(27 / 48, 6); // another device has none
	});
});

describe('drumSynthModels — reading a pad', () => {
	it('names a sound by its type and its model', () => {
		expect(drumSynthSound(1)).toEqual({ type: 'Kick', typeIndex: 0, name: 'Kick 90x', short: '90x' });
		expect(drumSynthSound(8)).toEqual({ type: 'HiHat', typeIndex: 3, name: 'HiHat TR', short: 'TR' });
		expect(drumSynthSound(24)).toEqual({ type: 'FX', typeIndex: 8, name: 'Liquid', short: 'Liquid' });
	});

	it('answers null for a row not read yet, a pad that is not a Drum Synth, and an index past the list', () => {
		for (const bad of [undefined, null, 25, -1, Number.NaN]) expect(drumSynthSound(bad)).toBeNull();
	});
});

describe('drumSynthModels — reading a device', () => {
	it("finds every sound by its type and its type's model", () => {
		DRUM_SYNTH_SOUNDS.forEach((sound, i) => {
			const model = i - firstDrumSynthSound(sound.typeIndex);
			expect(drumSynthSoundIndex(sound.typeIndex, model), sound.name).toBe(i);
		});
	});

	it('answers null for a chooser not read yet, a later type and a later model', () => {
		for (const [type, model] of [[undefined, 0], [0, undefined], [9, 0], [0, 3], [-1, 0]] as const) {
			expect(drumSynthSoundIndex(type, model)).toBeNull();
		}
	});
});

describe('drumSynthModels — stepping', () => {
	it("comes back round to the sound a pad was last on in each type, each pad its own", () => {
		const next = drumSynthStepper();
		let sound: number | null = 1; // Kick 90x
		for (let i = 0; i < 9; i++) sound = next('pad 36', sound, 'type');
		expect(sound).toBe(1);
		let other: number | null = 24; // Liquid, FX
		other = next('pad 37', other, 'type');
		expect(other).toBe(0); // Kick 80x: pad 37 was never on 90x
		expect(next('pad 36', 1, 'model')).toBe(2);
		expect(next('pad 36', null, 'type')).toBeNull();
	});

	it('goes round the nine types in order, FX back to Kick', () => {
		let index = 1; // Kick 90x
		const seen: string[] = [];
		for (let i = 0; i < 9; i++) {
			index = firstDrumSynthSound(nextDrumSynthType(DRUM_SYNTH_SOUNDS[index]));
			seen.push(DRUM_SYNTH_SOUNDS[index].name);
		}
		expect(seen).toEqual([
			'Snare TR', 'Rim TR', 'HiHat TR', 'Clap TR', 'Tom 80x', 'Simple Drum', 'Cymbal TR', 'Cow TR', 'Kick 80x'
		]);
	});

	it("goes round a type's own models and never leaves the type", () => {
		for (const type of DRUM_SYNTH_TYPES) {
			let index = DRUM_SYNTH_SOUNDS.findIndex((s) => s.type === type.name);
			const seen: string[] = [];
			for (let i = 0; i < type.models.length; i++) {
				seen.push(DRUM_SYNTH_SOUNDS[index].name);
				index = nextDrumSynthModel(index);
			}
			expect(seen, type.name).toEqual(type.models.map((m) => m.name));
			expect(DRUM_SYNTH_SOUNDS[index].name, type.name).toBe(type.models[0].name);
		}
	});
});
