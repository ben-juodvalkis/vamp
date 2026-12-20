/**
 * A palette chip carried onto the chain strip (ADR-574): the palette's
 * gesture says where the finger is over the strip, the strip says what
 * place in the chain that is and marks it. Two components in different
 * trees, so the hover is shared state, and the strip registers the one
 * function that reads its own chips.
 */

export interface StripTarget {
	/** The place among the strip's chips the new one would take. */
	slot: number;
	/** Live's index to move it to, or null for where Live puts it (the end of its side). */
	liveIndex: number | null;
}

type Resolver = (x: number, midi: boolean) => StripTarget | null;

let hover = $state<{ x: number; midi: boolean } | null>(null);
/** Each mounted strip's own reading, by its element: the one under the finger answers. */
const resolvers = new Map<Element, Resolver>();

export const stripDrop = {
	/** Where a carried chip is over the strip, or null when it is not. */
	get hover() {
		return hover;
	},
	setHover(next: { x: number; midi: boolean } | null) {
		if (next?.x === hover?.x && next?.midi === hover?.midi) return;
		hover = next;
	},
	/** A strip's own reading of its chips; returns the unregister. */
	register(strip: Element, fn: Resolver): () => void {
		resolvers.set(strip, fn);
		return () => {
			if (resolvers.get(strip) === fn) resolvers.delete(strip);
		};
	},
	/** The place in `strip` (the strip element under the finger) at `x`. */
	target(strip: Element, x: number, midi: boolean): StripTarget | null {
		return resolvers.get(strip)?.(x, midi) ?? null;
	}
};

/**
 * The place a chip dropped at `x` takes among chips whose centres are
 * `centres`: before the first whose centre is past it. Clamped to its side
 * of the instrument (`instrument`, a slot, or null): a MIDI effect before
 * it, any other after it.
 */
export function dropSlot(centres: readonly number[], x: number, instrument: number | null, midi: boolean): number {
	let slot = centres.filter((c) => c < x).length;
	if (instrument !== null) slot = midi ? Math.min(slot, instrument) : Math.max(slot, instrument + 1);
	return slot;
}
