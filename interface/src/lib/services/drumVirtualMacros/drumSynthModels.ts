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

/** The place in `DRUM_SYNTH_SOUNDS` of `Sound Type` `type` with its model chooser at `model`, or null when there is none. */
export function drumSynthSoundIndex(type: number | undefined, model: number | undefined): number | null {
	if (type === undefined || model === undefined) return null;
	const models = DRUM_SYNTH_TYPES[Math.round(type)]?.models;
	return models?.[Math.round(model)] ? firstDrumSynthSound(Math.round(type)) + Math.round(model) : null;
}

/** The models pitched by `Tune`; the rest are pitched by `Transpose`. The surface's `TUNE_MODELS`, which says where it was read. */
export const DRUM_SYNTH_TUNE_MODELS: ReadonlySet<string> = new Set([
	'Snare TR', 'Snare Acoustic', 'Rim TR', 'Zapp', 'HiHat TR', 'HiHat Digi', 'Spark', 'Clap TR', 'Cymbal TR', 'Cymbal RH', 'Cow TR'
]);

/** The parameter that pitches a sound; `Transpose` for one the list does not hold. */
export function drumSynthPitchParam(sound: DrumSynthSound | null): 'Transpose' | 'Tune' {
	return sound && DRUM_SYNTH_TUNE_MODELS.has(sound.name) ? 'Tune' : 'Transpose';
}

/** One control a sound has to itself: the parameter, named as Live does, and its name without the sound's. */
export interface DrumSynthOwnControl {
	param: string;
	label: string;
}

/** What one sound has that the others do not: up to three knobs (0..1), and at most one switch. */
export interface DrumSynthVoice {
	knobs: readonly (DrumSynthOwnControl & { bipolar?: boolean })[];
	mode: (DrumSynthOwnControl & { options: readonly string[] }) | null;
}

function voice(model: string, labels: readonly string[], mode: DrumSynthVoice['mode'] = null): DrumSynthVoice {
	return { knobs: labels.map((label) => ({ param: `${model} ${label}`, label })), mode };
}

/**
 * Each model's own controls, in Live's order: the surface's
 * `SOUND_CONTROLS`, which a pad's `voice1..3` and `voiceMode` rows count
 * through. `Mode` is the hat's `Type`, renamed beside the Type button.
 */
export const DRUM_SYNTH_VOICES: Readonly<Record<string, DrumSynthVoice>> = {
	'Kick 80x': voice('Kick 80x', ['Click']),
	'Kick 90x': voice('Kick 90x', ['Attack', 'Bend']),
	'Kick 78': voice('Kick 78', ['Click', 'Bend']),
	'Snare TR': voice('Snare TR', ['Snap']),
	'Snare Modal': voice('Snare Modal', ['Body', 'Hiss']),
	'Snare Acoustic': voice('Snare Acoustic', ['Tone']),
	'Rim TR': voice('Rim TR', []),
	Zapp: voice('Zapp', ['Snap']),
	'HiHat TR': voice('HiHat TR', ['Attack', 'Noise'], { param: 'HiHat TR Type', label: 'Mode', options: ['I', 'II'] }),
	'HiHat Digi': voice('HiHat Digi', ['Attack', 'Stereo'], { param: 'HiHat Digi Lock', label: 'Lock', options: ['Off', 'On'] }),
	Spark: voice('Spark', ['Stereo']),
	'Clap TR': voice('Clap TR', ['Tail', 'Stereo']),
	Marbles: voice('Marbles', ['Start', 'End'], { param: 'Material', label: 'Material', options: ['Marble', 'Wood', 'Plastic'] }),
	Guiro: voice('Guiro', ['Stroke']),
	'Tom 80x': voice('Tom 80x', ['Bend', 'Click']),
	'Tom 90x': voice('Tom 90x', ['Bend']),
	'Simple Drum': voice('Simple', ['Noise']),
	Bongo: voice('Bongo', ['Drive']),
	Timpani: {
		knobs: [
			{ param: 'Timpani Attack', label: 'Attack' },
			{ param: 'Timpani Bend', label: 'Bend', bipolar: true },
			{ param: 'Timpani Time', label: 'Time' }
		],
		mode: null
	},
	'Cymbal TR': voice('Cymbal TR', []),
	'Cymbal RH': voice('Cymbal RH', []),
	'Cow TR': voice('Cow TR', ['Reverb']),
	FM: {
		knobs: [
			{ param: 'FM Mod Amt', label: 'Amount' },
			{ param: 'FM Mod Rate', label: 'Rate' }
		],
		mode: null
	},
	Metallic: voice('Metallic', ['Smooth', 'Tone']),
	Liquid: voice('Liquid', ['Glide'])
};

/** The pad rows a sound's own controls are: its first, second and third knob, and its switch. */
export const DRUM_SYNTH_VOICE_KNOBS = ['voice1', 'voice2', 'voice3'] as const;
export const DRUM_SYNTH_VOICE_FUNCTIONS = [...DRUM_SYNTH_VOICE_KNOBS, 'voiceMode'] as const;

/** What `sound` has to itself, or null when it has nothing (or there is no sound). */
export function drumSynthVoice(sound: DrumSynthSound | null): DrumSynthVoice | null {
	const own = sound ? DRUM_SYNTH_VOICES[sound.name] : undefined;
	return own && (own.knobs.length || own.mode) ? own : null;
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

/**
 * What a tap on Type or Model picks next, as a place in
 * `DRUM_SYNTH_SOUNDS` (null: no sound to step from). It keeps the sound
 * each `key` (a pad, or a device) was last on per type, so going round the
 * types comes back to a pad's own 90x, not to the first kick in the list.
 */
export function drumSynthStepper(): (key: string, sound: number | null | undefined, part: 'type' | 'model') => number | null {
	const lastOfType = new Map<string, number>();
	return (key, sound, part) => {
		const from = drumSynthSound(sound);
		if (from === null) return null;
		const index = DRUM_SYNTH_SOUNDS.indexOf(from);
		if (part === 'model') return nextDrumSynthModel(index);
		lastOfType.set(`${key}|${from.typeIndex}`, index);
		const type = nextDrumSynthType(from);
		return lastOfType.get(`${key}|${type}`) ?? firstDrumSynthSound(type);
	};
}

/**
 * Where `Tune` goes (0..1) for a pitch in whole semitones. A Tune standing
 * between two keeps its distance, so a clap tuned to 8.27 comes back to 8.27;
 * `current` is where it stands, or null under a sound that ignores it. The
 * distance is remembered per `key` (a device), because it does not show at
 * the end of the travel. The surface's `DrumSynthPitchParam` is the kit's.
 */
export function drumSynthTune(): (key: string, semitones: number, current: number | null) => number {
	const held = new Map<string, { fine: number; ours: number }>();
	const travel = 2 * DRUM_SYNTH_PITCH_RANGE;
	return (key, semitones, current) => {
		let { fine, ours } = held.get(key) ?? { fine: 0, ours: NaN };
		// A Tune where we put it is ours still; anywhere else, Live moved it.
		if (current !== null && !(Math.abs(current - ours) <= 1e-6)) {
			const exact = current * travel;
			fine = exact - Math.round(exact);
		}
		ours = Math.min(1, Math.max(0, (semitones + fine + DRUM_SYNTH_PITCH_RANGE) / travel));
		held.set(key, { fine, ours });
		return ours;
	};
}
