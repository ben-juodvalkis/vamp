/** How the clip editor names and inks a note. */

import { paintModeReactive } from '$lib/utils/paintMode.svelte';
import { AMOUNT_INK_LIGHT_L, amountInk, deviceInk, inkShade } from '$lib/utils/formatters/trackFormatters';

export const VELOCITY_MAX = 127;

// The gutter's naming (C4 = 60, as it always drew the Cs).
const PITCH_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export function pitchName(p: number): string {
	return `${PITCH_NAMES[((p % 12) + 12) % 12]}${Math.floor(p / 12) - 1}`;
}

/** The least of its cell a note's bar fills, so the quietest note stays seen. */
export const VELOCITY_FLOOR = 0.18;

/**
 * How much of its cell's height a note's bar fills (2026-11-30, the user's
 * call): velocity as height, anchored at the cell's foot, from
 * VELOCITY_FLOOR at velocity 0 to the whole cell at 127. Drawn only: the
 * note still answers to its whole cell.
 */
export function velocityHeight(velocity: number): number {
	const t = Math.min(1, Math.max(0, velocity / VELOCITY_MAX));
	return VELOCITY_FLOOR + (1 - VELOCITY_FLOOR) * t;
}

/**
 * GRATICULE (§5.4): velocity drives BOTH saturation (toward signal-dim)
 * and alpha — shared by the notes and the velocity-lane bars for visual
 * rhyme. The hue anchor is the track's amount ink (ADR-544: a note is an
 * amount of its track, so on the light theme it takes the deeper ink a
 * knob's arc does; the name-block ink was too pale on paper); a Drum Rack
 * pad's chain colour (`pad`) goes through `padInk` instead.
 */
export function noteColor(color: string | undefined, velocity: number, pad = false): string {
	const t = Math.min(1, Math.max(0, velocity / VELOCITY_MAX));
	const satPct = Math.round((0.45 + 0.55 * t) * 100);
	const alphaPct = Math.round((0.5 + 0.5 * t) * 100);
	const ink = color ? (pad ? padNoteInk(color) : amountInk(color, paintModeReactive())) : 'var(--signal-dim)';
	const sat = `color-mix(in oklab, ${ink} ${satPct}%, var(--signal-dim))`;
	return `color-mix(in oklab, ${sat} ${alphaPct}%, transparent)`;
}

/**
 * A pad's chain colour as ink: brightened to read as a line or a name the
 * way the track's is, but a grey pad stays grey (`deviceInk`), as its tile
 * in the pad grid is — `trackInk` would tint it.
 */
export function padInk(color: string): string {
	return deviceInk(color, paintModeReactive());
}

/**
 * A pad's chain colour as a note's fill: `padInk`, taken to the lightness
 * an amount has on the light theme (ADR-544), where the brightened ink is
 * as pale on paper as the track's was. The gutter's chip and its lit row
 * keep `padInk`: a fill with dark text on it wants the light one.
 */
export function padNoteInk(color: string): string {
	const ink = padInk(color);
	return paintModeReactive() === 'light' ? inkShade(ink, AMOUNT_INK_LIGHT_L) : ink;
}
