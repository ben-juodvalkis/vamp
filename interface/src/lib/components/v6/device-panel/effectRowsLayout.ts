/**
 * The FX section's two fixed rows (ADR-563): which effect sits where.
 * Laid out by Ben in the Effect rows planner, 2026-12-11. A place is a
 * `DEVICE_PRESETS` key, a 1-based row and column, and a width in units;
 * Utility stands in its own column after the units, both rows tall.
 */
import type { DeviceTypeKey } from '$lib/config/fxGridLayout';

export interface RowPlace {
	type: DeviceTypeKey;
	row: number;
	col: number;
	span: number;
	/** Rows tall; 1 unless it is Utility's column. */
	rows?: number;
	label?: string;
}

/** Units across a row; Utility's column is one more. */
export const ROW_UNITS = 14;

/** The top row's first two places follow the track. */
export const LEAD: { audio: DeviceTypeKey[]; midi: DeviceTypeKey[] } = {
	audio: ['guitar', 'bass'],
	midi: ['random', 'arpeggiator']
};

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

/** Every place but the lead pair (columns 1–2 of the top row). */
export const EFFECT_ROWS: RowPlace[] = [
	...row(1, 3, [
		['ott', 1],
		['squash', 1],
		['eq', 2],
		['filter', 2],
		['drum', 1],
		['pedal', 1],
		['roar', 2],
		['tremolo', 2]
	]),
	...row(2, 1, [
		['chorus', 1],
		['smudge', 1],
		['glitchLoop', 1],
		['variation', 1],
		['pitchHack', 2],
		['octave', 1],
		['grainDelay', 2],
		['echo', 2],
		['reverb', 2]
	]),
	{ type: 'utility', row: 1, col: ROW_UNITS + 1, span: 1, rows: 2, label: LABELS.utility }
];
