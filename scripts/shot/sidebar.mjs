/**
 * The browser's sidebar as `/api/sidebar` answers it (ADR-579), for a page
 * with no Mac behind it: the screenshot harness and the browser demo. Each
 * page starts from the list given and keeps its own changes.
 */

import { applySidebarChange, newFolderButton } from '../../interface/src/lib/utils/sidebarButtons.ts';
import BUTTONS from './fixtures/sidebar.json' with { type: 'json' };

/** The rig's: its seven Places, then Guitar and Mic. */
export const RIG_SIDEBAR = BUTTONS;

/** Eighteen buttons: the rig's, then nine more folders. */
export const FULL_SIDEBAR = [
	...BUTTONS,
	...[
		['Kicks', 'pink'], ['Loops', 'orange'], ['Sub', 'blue'], ['Risers', 'magenta'], ['Strings', 'teal'],
		['Organ', 'yellow'], ['Pads', 'violet'], ['Vocal', 'green'], ['Texture', 'grey']
	].map(([name, color]) => ({ ...BUTTONS[0], id: name.toLowerCase(), name, color }))
];

/** A Mac nobody has set up: Live's own Sounds, with a patch that already plays. */
export const FIRST_SIDEBAR = [
	{
		...newFolderButton('sounds', { key: 'category:Sounds', name: 'Sounds', role: null }),
		patch: { name: 'Soft Pad', path: 'Pad/Soft Pad.adv', fullPath: '/Sounds/Pad/Soft Pad.adv', type: '.adv', kind: 'instrument', folder: ['Pad'] }
	}
];

/** `answer()` is the GET's body, `answer(change)` the PUT's. */
export function createSidebar(buttons = RIG_SIDEBAR) {
	let list = buttons;
	return {
		answer(change) {
			if (change) list = applySidebarChange(list, change);
			return { buttons: list };
		}
	};
}
