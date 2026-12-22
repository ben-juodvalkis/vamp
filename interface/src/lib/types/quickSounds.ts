import type { Preset } from '$lib/services/adapters/browserAdapter';

/**
 * A starred sound (ADR-577): what a load needs of a catalog item, without its
 * thumbnail and tags. Kept as picked, so the tap loads what the tile would.
 */
export type QuickSound = Pick<
	Preset,
	'name' | 'path' | 'fullPath' | 'type' | 'kind' | 'plugin' | 'vendorColor' | 'role' | 'source' | 'placePath'
>;

/** Each Place's starred sounds by its rail id (`place:bass`), in the order they were starred. */
export type QuickSounds = Record<string, QuickSound[]>;
