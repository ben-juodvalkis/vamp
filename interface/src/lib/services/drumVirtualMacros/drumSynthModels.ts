/**
 * Drum Synth's sounds (ADR-574, ADR-575): what one Drum Synth pad's
 * `sound` row names.
 *
 * A Drum Synth's `Sound Type` picks one of nine types and each type has
 * its own model chooser; a type and its model together are one sound, and
 * there are 25. The row is that pair as one number, its place in
 * `DRUM_SYNTH_SOUNDS`: the types in Live's order, each type's models in
 * theirs. The surface holds the same list
 * (`surface/components/drum_synth_models.py`) and sets Live's two
 * choosers from it.
 *
 * Every name here is Live's, measured on `80s Drum Synth Kit` (2026-12-19);
 * `drumSynthModels.test.ts` checks the list against the dump
 * (`docs/reference/instruments/dumps/Drum_Synth.json`).
 */

export interface DrumSynthType {
	/** Live's name for the type ("Kick"). */
	name: string;
	/** The parameter that picks this type's model. */
	modelParam: string;
	/** Live's name for each model, and the name without its type ("90x"), which is drawn beside the type. */
	models: readonly { name: string; short: string }[];
}

function type(name: string, modelParam: string, models: readonly (readonly [string, string])[]): DrumSynthType {
	return { name, modelParam, models: models.map(([model, short]) => ({ name: model, short })) };
}

export const DRUM_SYNTH_TYPES: readonly DrumSynthType[] = [
	type('Kick', 'Kick Model', [['Kick 80x', '80x'], ['Kick 90x', '90x'], ['Kick 78', '78']]),
	type('Snare', 'Snare Model', [['Snare TR', 'TR'], ['Snare Modal', 'Modal'], ['Snare Acoustic', 'Acoustic']]),
	type('Rim Shot', 'Rim Model', [['Rim TR', 'TR'], ['Zapp', 'Zapp']]),
	type('HiHat', 'HiHat Model', [['HiHat TR', 'TR'], ['HiHat Digi', 'Digi'], ['Spark', 'Spark']]),
	type('Clap', 'Clap Model', [['Clap TR', 'TR'], ['Marbles', 'Marbles'], ['Guiro', 'Guiro']]),
	type('Tom', 'Tom Model', [['Tom 80x', '80x'], ['Tom 90x', '90x']]),
	type('Percussion', 'Perc Model', [['Simple Drum', 'Simple'], ['Bongo', 'Bongo'], ['Timpani', 'Timpani']]),
	type('Cymbal', 'Cymbal Model', [['Cymbal TR', 'TR'], ['Cymbal RH', 'RH']]),
	type('FX', 'FX Model', [['Cow TR', 'Cow'], ['FM', 'FM'], ['Metallic', 'Metallic'], ['Liquid', 'Liquid']])
];

/** One sound: its type's name and place, Live's name for the model, and the model's name without its type. */
export interface DrumSynthSound {
	type: string;
	typeIndex: number;
	name: string;
	short: string;
}

/** Every sound, in the order a `sound` row counts them. */
export const DRUM_SYNTH_SOUNDS: readonly DrumSynthSound[] = DRUM_SYNTH_TYPES.flatMap((t, typeIndex) =>
	t.models.map((m) => ({ type: t.name, typeIndex, ...m }))
);

/** Drum Synth's pitch runs ±24 (its `Transpose`, or the whole of its `Tune`), half the samplers' ±48. */
export const DRUM_SYNTH_PITCH_RANGE = 24;

/** The sound a `sound` row names, or null (unread, a pad that is not a Drum Synth, or one a later Live added). */
export function drumSynthSound(index: number | null | undefined): DrumSynthSound | null {
	if (typeof index !== 'number' || !Number.isFinite(index)) return null;
	return DRUM_SYNTH_SOUNDS[Math.round(index)] ?? null;
}

/** The next type round from `sound`'s, FX back to Kick. */
export function nextDrumSynthType(sound: DrumSynthSound): number {
	return (sound.typeIndex + 1) % DRUM_SYNTH_TYPES.length;
}

/** The first sound of a type, by place in `DRUM_SYNTH_SOUNDS`. */
export function firstDrumSynthSound(typeIndex: number): number {
	return DRUM_SYNTH_SOUNDS.findIndex((s) => s.typeIndex === typeIndex);
}

/** The next model round of the sound's own type, by place in `DRUM_SYNTH_SOUNDS`. */
export function nextDrumSynthModel(index: number): number {
	const { typeIndex } = DRUM_SYNTH_SOUNDS[index];
	return DRUM_SYNTH_SOUNDS[index + 1]?.typeIndex === typeIndex ? index + 1 : firstDrumSynthSound(typeIndex);
}
