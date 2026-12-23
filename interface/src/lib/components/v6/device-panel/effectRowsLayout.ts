/**
 * The FX section's two fixed rows (ADR-563): which effect sits where.
 * Laid out by Ben in the Effect rows planner, 2026-12-11. A place is a
 * `DEVICE_PRESETS` key, a 1-based row and column, and a width in units;
 * Utility is a place like the others, one row tall, at the bottom row's
 * right end.
 */
import type { DeviceTypeKey } from '$lib/config/fxGridLayout';
import constants from '$config/constants.json';
import { isBassChain } from './deviceControls';

export interface RowPlace {
	type: DeviceTypeKey;
	row: number;
	col: number;
	span: number;
	label?: string;
}

/** Units across a row, Utility's place included. */
export const ROW_UNITS = 11;


export const LABELS: Partial<Record<DeviceTypeKey, string>> = {
	guitar: 'Guitar',
	bass: 'Bass',
	random: 'Rand',
	arpeggiator: 'Arp',
	ott: 'Multi',
	squash: 'Glue',
	eq: 'EQ',
	filter: 'Filter',
	drum: 'Drum',
	pedal: 'Pedal',
	saturator: 'Saturator',
	roar: 'Roar',
	tremolo: 'Trem',
	chorus: 'Chorus',
	smudge: 'Blur',
	glitchLoop: 'Glitch',
	variation: 'Stutter',
	pitchHack: 'Pitch Hack',
	octave: 'Shift',
	grainDelay: 'Grain',
	echo: 'Echo',
	reverb: 'Reverb',
	utility: 'Utility'
};

/** Lay a row out left to right from a column, each `[type, span]`. */
function row(r: number, from: number, items: [DeviceTypeKey, number][]): RowPlace[] {
	let col = from;
	return items.map(([type, span]) => {
		const place = { type, row: r, col, span, label: LABELS[type] };
		col += span;
		return place;
	});
}

/** The top row's first two units follow the track: Pedal and the amp (`ampPlace`) on audio, a pair of MIDI effects on MIDI. */
export const LEAD: { audio: RowPlace[]; midi: RowPlace[] } = {
	audio: row(1, 1, [
		['pedal', 1],
		['guitar', 1]
	]),
	midi: row(1, 1, [
		['random', 1],
		['arpeggiator', 1]
	])
};

/** Every place but the lead (columns 1–2 of the top row). Ben's layout of 2026-12-11, 17:17; Saturator in Pedal's place and Roar before Drum since 2026-12-22. */
export const EFFECT_ROWS: RowPlace[] = [
	...row(1, 3, [
		['squash', 1],
		['ott', 1],
		['eq', 2],
		['filter', 2],
		['saturator', 1],
		['roar', 1],
		['drum', 1]
	]),
	...row(2, 1, [
		['tremolo', 2],
		['chorus', 1],
		['variation', 1],
		['pitchHack', 1],
		['octave', 1],
		['echo', 2],
		['reverb', 2],
		['utility', 1]
	])
];

/** The audio track's amp place: the Bass Amp on a chain that has one and no Guitar, else the Guitar (ADR-586). */
export function ampPlace(place: RowPlace, has: (type: DeviceTypeKey) => boolean): RowPlace {
	return place.type === 'guitar' && has('bass') && !has('guitar') ? { ...place, type: 'bass', label: LABELS.bass } : place;
}

/** A loaded amp's name and ink (ADR-583): a Guitar/Bass rack's by its switch, which the Guitar alone leaves at 0. */
export function ampFace(chain: number | undefined): { label: string; ink: string } {
	return isBassChain(chain)
		? { label: 'Bass', ink: constants.vendors.amps.bass.color }
		: { label: 'Guitar', ink: constants.vendors.amps.guitar.color };
}

/** Utility's place, which the Chain button sits on. */
export const UTILITY_PLACE = EFFECT_ROWS.find((p) => p.type === 'utility')!;
