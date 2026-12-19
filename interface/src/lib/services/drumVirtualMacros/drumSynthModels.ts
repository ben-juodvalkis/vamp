/**
 * Drum Synth's sound types and models (ADR-574): what one Drum Synth pad's
 * `synthType` / `synthModel` rows name, and what its `voice1` … `voice3`
 * and `voiceMode` rows are on each model.
 *
 * A Drum Synth lists the same 57 parameters whatever it plays: `Sound
 * Type` picks one of nine types, each type has its own model chooser, and
 * each model owns up to three knobs and at most one switch, named after it
 * (`Kick 90x Attack`, `HiHat TR Type`). The surface resolves the pad rows
 * to those parameters by name (`surface/components/drum_synth_models.py`,
 * the same table); this side only needs to say what to call them, so a
 * pad's two index rows are enough to label its controls and the census
 * carries nothing per model.
 *
 * Every name here is Live's, measured on `80s Drum Synth Kit` (2026-12-19);
 * `drumSynthModels.test.ts` checks the table against the dump
 * (`docs/reference/instruments/dumps/Drum_Synth.json`). `Material` (Marble
 * / Wood / Plastic) is taken to be the Marbles model's from where Live
 * lists it, between the Clap TR and Marbles knobs.
 */

/** One knob a model owns: Live's parameter name and the name the view draws. */
export interface DrumSynthKnob {
	param: string;
	label: string;
}

/** A model's switch: its parameter, a name for it and Live's option names. */
export interface DrumSynthSwitch {
	param: string;
	label: string;
	options: readonly string[];
}

export interface DrumSynthModel {
	/** Live's name for the model ("Kick 90x"). */
	name: string;
	/** The name without its type, for a tab beside the type ("90x"). */
	short: string;
	/** `voice1` … `voice3`, in Live's order. */
	knobs: readonly DrumSynthKnob[];
	/** `voiceMode`, or null. */
	mode: DrumSynthSwitch | null;
}

export interface DrumSynthType {
	/** Live's name for the type ("Kick"). */
	name: string;
	/** The parameter that picks this type's model. */
	modelParam: string;
	models: readonly DrumSynthModel[];
}

function model(
	name: string,
	short: string,
	knobs: readonly (readonly [string, string])[] = [],
	mode: DrumSynthSwitch | null = null
): DrumSynthModel {
	return { name, short, knobs: knobs.map(([param, label]) => ({ param, label })), mode };
}

export const DRUM_SYNTH_TYPES: readonly DrumSynthType[] = [
	{
		name: 'Kick',
		modelParam: 'Kick Model',
		models: [
			model('Kick 80x', '80x', [['Kick 80x Click', 'Click']]),
			model('Kick 90x', '90x', [['Kick 90x Attack', 'Attack'], ['Kick 90x Bend', 'Bend']]),
			model('Kick 78', '78', [['Kick 78 Click', 'Click'], ['Kick 78 Bend', 'Bend']])
		]
	},
	{
		name: 'Snare',
		modelParam: 'Snare Model',
		models: [
			model('Snare TR', 'TR', [['Snare TR Snap', 'Snap']]),
			model('Snare Modal', 'Modal', [['Snare Modal Body', 'Body'], ['Snare Modal Hiss', 'Hiss']]),
			model('Snare Acoustic', 'Acoustic', [['Snare Acoustic Tone', 'Tone']])
		]
	},
	{
		name: 'Rim Shot',
		modelParam: 'Rim Model',
		models: [model('Rim TR', 'TR'), model('Zapp', 'Zapp', [['Zapp Snap', 'Snap']])]
	},
	{
		name: 'HiHat',
		modelParam: 'HiHat Model',
		models: [
			model('HiHat TR', 'TR', [['HiHat TR Attack', 'Attack'], ['HiHat TR Noise', 'Noise']], {
				param: 'HiHat TR Type',
				label: 'Type',
				options: ['I', 'II']
			}),
			model('HiHat Digi', 'Digi', [['HiHat Digi Attack', 'Attack'], ['HiHat Digi Stereo', 'Stereo']], {
				param: 'HiHat Digi Lock',
				label: 'Lock',
				options: ['Off', 'On']
			}),
			model('Spark', 'Spark', [['Spark Stereo', 'Stereo']])
		]
	},
	{
		name: 'Clap',
		modelParam: 'Clap Model',
		models: [
			model('Clap TR', 'TR', [['Clap TR Tail', 'Tail'], ['Clap TR Stereo', 'Stereo']]),
			model('Marbles', 'Marbles', [['Marbles Start', 'Start'], ['Marbles End', 'End']], {
				param: 'Material',
				label: 'Material',
				options: ['Marble', 'Wood', 'Plastic']
			}),
			model('Guiro', 'Guiro', [['Guiro Stroke', 'Stroke']])
		]
	},
	{
		name: 'Tom',
		modelParam: 'Tom Model',
		models: [
			model('Tom 80x', '80x', [['Tom 80x Bend', 'Bend'], ['Tom 80x Click', 'Click']]),
			model('Tom 90x', '90x', [['Tom 90x Bend', 'Bend']])
		]
	},
	{
		name: 'Percussion',
		modelParam: 'Perc Model',
		models: [
			model('Simple Drum', 'Simple', [['Simple Noise', 'Noise']]),
			model('Bongo', 'Bongo', [['Bongo Drive', 'Drive']]),
			model('Timpani', 'Timpani', [['Timpani Attack', 'Attack'], ['Timpani Bend', 'Bend'], ['Timpani Time', 'Time']])
		]
	},
	{
		name: 'Cymbal',
		modelParam: 'Cymbal Model',
		models: [model('Cymbal TR', 'TR'), model('Cymbal RH', 'RH')]
	},
	{
		name: 'FX',
		modelParam: 'FX Model',
		models: [
			model('Cow TR', 'Cow', [['Cow TR Reverb', 'Reverb']]),
			model('FM', 'FM', [['FM Mod Amt', 'Amount'], ['FM Mod Rate', 'Rate']]),
			model('Metallic', 'Metallic', [['Metallic Smooth', 'Smooth'], ['Metallic Tone', 'Tone']]),
			model('Liquid', 'Liquid', [['Liquid Glide', 'Glide']])
		]
	}
];

/** Live's type names in index order, for the type chooser. */
export const DRUM_SYNTH_TYPE_NAMES: readonly string[] = DRUM_SYNTH_TYPES.map((t) => t.name);

/** Drum Synth's `Transpose` runs ±24, half the samplers' ±48. */
export const DRUM_SYNTH_PITCH_RANGE = 24;

/** How many knobs a model can own (`voice1` … `voice3`). */
export const DRUM_SYNTH_VOICE_KNOBS = 3;

function at<T>(list: readonly T[], index: number | null | undefined): T | null {
	if (typeof index !== 'number' || !Number.isFinite(index)) return null;
	return list[Math.round(index)] ?? null;
}

/** The type a `synthType` row names, or null (unread, or one a later Live added). */
export function drumSynthType(type: number | null | undefined): DrumSynthType | null {
	return at(DRUM_SYNTH_TYPES, type);
}

/** The model a pad's `synthType` and `synthModel` rows name, or null. */
export function drumSynthModel(
	type: number | null | undefined,
	modelIndex: number | null | undefined
): DrumSynthModel | null {
	const t = drumSynthType(type);
	return t ? at(t.models, modelIndex) : null;
}
