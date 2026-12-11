/**
 * A tile's ink, named by what it sits in (ADR-563): the effect rows draw
 * each place in its family's colour, where every other tile wears the
 * selected track's (ADR-544), and name each place themselves, so a tile
 * inside one draws no title of its own. `BaseDeviceControl` reads the ink
 * at its colour chokepoint; `TileInk.svelte` provides it around one place.
 */
import { getContext, setContext } from 'svelte';

const TILE_INK = Symbol('tile-ink');

interface TilePlace {
	ink: () => string | undefined;
	/** One unit wide: an XY draws as its Y alone (`ySlider`). */
	narrow: () => boolean;
}

export function provideTileInk(ink: () => string | undefined, narrow: () => boolean = () => false): void {
	setContext(TILE_INK, { ink, narrow } satisfies TilePlace);
}

export function readTileInk(): () => string | undefined {
	return getContext<TilePlace | undefined>(TILE_INK)?.ink ?? (() => undefined);
}

/** True inside a place one unit wide. */
export function readTileNarrow(): () => boolean {
	return getContext<TilePlace | undefined>(TILE_INK)?.narrow ?? (() => false);
}

/** True inside a place that draws its own name: the control draws no title. */
export function readTileNamed(): boolean {
	return getContext(TILE_INK) !== undefined;
}
