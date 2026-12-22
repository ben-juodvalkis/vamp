/**
 * The colors a sidebar button can wear (ADR-579), as hexes: the browser's own
 * palette (`vendors` in the config), so a button and the folder it shows can
 * match.
 */
import constants from '$config/constants.json';
import type { SidebarColor } from '$lib/types/sidebar';
import { registerFinishedInk } from '$lib/utils/formatters/trackFormatters';

const { types, special } = constants.vendors;

export const SIDEBAR_COLOR_HEX: Record<SidebarColor, string> = {
	pink: types.drum.color,
	orange: types.perc.color,
	yellow: types.key.color,
	green: special.audio.color,
	teal: types.inst.color,
	blue: types.bass.color,
	violet: types.synth.color,
	magenta: types.fx.color,
	// Finished, or the ink envelope would give it a hue.
	grey: registerFinishedInk('#a8a8a4')
};
