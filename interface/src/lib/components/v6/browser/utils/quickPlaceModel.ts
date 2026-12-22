import type { Preset } from '$lib/services/adapters';

/**
 * The sound a tap on a Place's button loads: `steps` on from the one the
 * track holds, round to the top again; from the top when the track holds none
 * of them. Null when that is the sound already there, or the list is empty.
 */
export function soundAfter(sounds: readonly Preset[], held: string | null, steps = 1): Preset | null {
	if (!sounds.length) return null;
	const at = sounds.findIndex((s) => s.fullPath === held);
	const next = (at + steps) % sounds.length;
	return next === at ? null : sounds[next];
}
