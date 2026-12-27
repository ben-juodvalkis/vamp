/**
 * Scale and Root Note Data
 * Maps indices to display names for Live's scale system
 * Based on Live Object Model (LOM) scale_name and root_note properties
 */

/**
 * Root notes (0-11)
 * Chromatic scale starting from C
 */
import { logger } from '$lib/utils/logger';
export const ROOT_NOTES = [
	'C',
	'C#',
	'D',
	'D#',
	'E',
	'F',
	'F#',
	'G',
	'G#',
	'A',
	'A#',
	'B'
] as const;

/**
 * Scale names (0-34) — Live's 35, in Live's own order.
 * Must equal the surface's `key_detect.LIVE_SCALE_NAMES`, which refuses any
 * other name (ADR-446); `tests/test_key_detect.py` compares the two lists.
 */
export const SCALE_NAMES = [
	'Major',
	'Minor',
	'Dorian',
	'Mixolydian',
	'Lydian',
	'Phrygian',
	'Locrian',
	'Whole Tone',
	'Half-whole Dim.',
	'Whole-half Dim.',
	'Minor Blues',
	'Minor Pentatonic',
	'Major Pentatonic',
	'Harmonic Minor',
	'Harmonic Major',
	'Dorian #4',
	'Phrygian Dominant',
	'Melodic Minor',
	'Lydian Augmented',
	'Lydian Dominant',
	'Super Locrian',
	'8-Tone Spanish',
	'Bhairav',
	'Hungarian Minor',
	'Hirajoshi',
	'In-Sen',
	'Iwato',
	'Kumoi',
	'Pelog Selisir',
	'Pelog Tembung',
	'Messiaen 3',
	'Messiaen 4',
	'Messiaen 5',
	'Messiaen 6',
	'Messiaen 7'
] as const;

/**
 * Each scale's semitones above its root, in `SCALE_NAMES`' order: the
 * surface's `key_detect.LIVE_SCALES`, read back from Live.
 * `tests/test_key_detect.py` compares the two.
 */
export const SCALE_INTERVALS: readonly (readonly number[])[] = [
	[0, 2, 4, 5, 7, 9, 11], // Major
	[0, 2, 3, 5, 7, 8, 10], // Minor
	[0, 2, 3, 5, 7, 9, 10], // Dorian
	[0, 2, 4, 5, 7, 9, 10], // Mixolydian
	[0, 2, 4, 6, 7, 9, 11], // Lydian
	[0, 1, 3, 5, 7, 8, 10], // Phrygian
	[0, 1, 3, 5, 6, 8, 10], // Locrian
	[0, 2, 4, 6, 8, 10], // Whole Tone
	[0, 1, 3, 4, 6, 7, 9, 10], // Half-whole Dim.
	[0, 2, 3, 5, 6, 8, 9, 11], // Whole-half Dim.
	[0, 3, 5, 6, 7, 10], // Minor Blues
	[0, 3, 5, 7, 10], // Minor Pentatonic
	[0, 2, 4, 7, 9], // Major Pentatonic
	[0, 2, 3, 5, 7, 8, 11], // Harmonic Minor
	[0, 2, 4, 5, 7, 8, 11], // Harmonic Major
	[0, 2, 3, 6, 7, 9, 10], // Dorian #4
	[0, 1, 4, 5, 7, 8, 10], // Phrygian Dominant
	[0, 2, 3, 5, 7, 9, 11], // Melodic Minor
	[0, 2, 4, 6, 8, 9, 11], // Lydian Augmented
	[0, 2, 4, 6, 7, 9, 10], // Lydian Dominant
	[0, 1, 3, 4, 6, 8, 10], // Super Locrian
	[0, 1, 3, 4, 5, 6, 8, 10], // 8-Tone Spanish
	[0, 1, 4, 5, 7, 8, 11], // Bhairav
	[0, 2, 3, 6, 7, 8, 11], // Hungarian Minor
	[0, 2, 3, 7, 8], // Hirajoshi
	[0, 1, 5, 7, 10], // In-Sen
	[0, 1, 5, 6, 10], // Iwato
	[0, 2, 3, 7, 9], // Kumoi
	[0, 1, 3, 7, 8], // Pelog Selisir
	[0, 1, 5, 7, 8], // Pelog Tembung
	[0, 2, 3, 4, 6, 7, 8, 10, 11], // Messiaen 3
	[0, 1, 2, 5, 6, 7, 8, 11], // Messiaen 4
	[0, 1, 5, 6, 7, 11], // Messiaen 5
	[0, 2, 4, 5, 6, 8, 10, 11], // Messiaen 6
	[0, 1, 2, 3, 5, 6, 7, 8, 9, 11], // Messiaen 7
];

/** Every MIDI pitch in a key, lowest first (`scale` indexes `SCALE_NAMES`). */
export function pitchesInKey(root: number, scale: number): number[] {
	const inScale = new Set((SCALE_INTERVALS[scale] ?? SCALE_INTERVALS[0]).map((i) => (root + i) % 12));
	return Array.from({ length: 128 }, (_, p) => p).filter((p) => inScale.has(p % 12));
}

/**
 * Get root note name by index
 */
export function getRootNoteName(index: number): string {
	if (index < 0 || index >= ROOT_NOTES.length) {
		logger.warn(`Invalid root note index: ${index}`, { component: 'scales' });
		return 'C'; // Default fallback
	}
	return ROOT_NOTES[index];
}

/**
 * Get scale name by index
 */
export function getScaleName(index: number): string {
	if (index < 0 || index >= SCALE_NAMES.length) {
		logger.warn(`Invalid scale index: ${index}`, { component: 'scales' });
		return 'Major'; // Default fallback
	}
	return SCALE_NAMES[index];
}

/**
 * Get root note index by name
 */
export function getRootNoteIndex(name: string): number {
	// Cast to readonly string[] to allow indexOf with any string
	const index = (ROOT_NOTES as readonly string[]).indexOf(name);
	return index >= 0 ? index : 0; // Default to C
}

/**
 * Get scale index by name
 */
export function getScaleIndex(name: string): number {
	// Cast to readonly string[] to allow indexOf with any string
	const index = (SCALE_NAMES as readonly string[]).indexOf(name);
	return index >= 0 ? index : 0; // Default to Major
}
