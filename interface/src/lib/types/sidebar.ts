import type { Preset } from '$lib/services/adapters/browserAdapter';

/**
 * A Place's default patch (ADR-577): what a load needs of a catalog item,
 * without its thumbnail and tags, and the folder it was picked in (the
 * browser's `currentPath`), which is where a tap opens.
 */
export type DefaultPatch = Pick<
	Preset,
	'name' | 'path' | 'fullPath' | 'type' | 'kind' | 'plugin' | 'vendorColor' | 'role' | 'source' | 'placePath'
> & { folder: string[] };

/** The sidebar's audio buttons (ADR-578). */
export const AUDIO_BUTTONS = ['guitar', 'bass', 'mic'] as const;
export type AudioButton = (typeof AUDIO_BUTTONS)[number];

/** What the player has set for the sidebar's buttons, kept on the Mac. */
export interface SidebarSettings {
	/** Each Place's default patch by its rail id (`place:bass`). */
	defaults: Record<string, DefaultPatch>;
	/** The Live input each audio button's tracks record, as Live names it (`3/4`). */
	inputs: Partial<Record<AudioButton, string>>;
}
