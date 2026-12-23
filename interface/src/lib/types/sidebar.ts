import type { DeviceTypeKey } from '$lib/config/fxGridLayout';
import type { Preset } from '$lib/services/adapters/browserAdapter';

/**
 * The patch a folder button's tap loads (ADR-577): what a load needs of a
 * catalog item, without its thumbnail and tags, and the folder it was picked
 * in (the browser's `currentPath`), which is where the tap opens.
 */
export type DefaultPatch = Pick<
	Preset,
	'name' | 'path' | 'fullPath' | 'type' | 'kind' | 'plugin' | 'vendorColor' | 'role' | 'source' | 'placePath'
> & {
	folder: string[];
	/** The Mac's word, never saved: the file is not there now. */
	missing?: true;
};

/** The colors a button can wear. A label only: a track is colored by what is loaded on it. */
export const SIDEBAR_COLORS = ['pink', 'orange', 'yellow', 'green', 'teal', 'blue', 'violet', 'magenta', 'grey'] as const;
export type SidebarColor = (typeof SIDEBAR_COLORS)[number];

/** What letting go on a folder in a button's slide-out loads (ADR-585): the folder's path in the Place, and its patch. */
export interface FolderPatch {
	path: string[];
	patch: DefaultPatch;
}

/** A folder of sounds: one of Live's Places, categories or Collections. */
export interface FolderButton {
	id: string;
	kind: 'folder';
	name: string;
	color: SidebarColor;
	/** The Live library source it shows (`LibrarySource.key`): `place:/…/Drum`, `category:Sounds`. */
	place: string;
	/** The folder inside it the button opens in; empty for the whole of it. */
	folder: string[];
	/** What a tap loads; null just opens. */
	patch: DefaultPatch | null;
	/** What the folders it slides out load; one that is not here loads the first preset in it. */
	folderPatches?: FolderPatch[];
	/** A new user's first button, whose patch the Mac picks once it has read the folder. */
	starter?: true;
}

/** An audio track ready to record (ADR-578). */
export interface AudioSetup {
	/** What the track is called. */
	name: string;
	/** The Live input it records, as Live names it (`3/4`); '' leaves Live's own default. */
	input: string;
	/** The effect it starts with; '' for none. */
	effect: DeviceTypeKey | '';
}

/** A button that makes one: its own by a tap, or one of those it slides out (ADR-586). */
export interface AudioButton extends AudioSetup {
	id: string;
	kind: 'audio';
	color: SidebarColor;
	choices?: AudioSetup[];
}

export type SidebarButton = FolderButton | AudioButton;

/** What an edit may change; the kind, the id and the Place stay. */
export type SidebarEdit = Partial<Pick<FolderButton, 'name' | 'color' | 'folder' | 'patch' | 'folderPatches'> & Pick<AudioButton, 'input' | 'effect' | 'choices'>>;

/**
 * One change to the sidebar (ADR-579). Each names what it touches, and the
 * Mac applies it to the list as it stands there, so two devices changing
 * different buttons cannot undo each other. `before` is a button's id; null
 * or absent is the end. `keep` saves the list as it is.
 */
export type SidebarChange =
	| { op: 'add'; button: SidebarButton; before?: string | null }
	| { op: 'edit'; id: string; set: SidebarEdit }
	| { op: 'move'; id: string; before: string | null }
	| { op: 'remove'; id: string }
	| { op: 'keep' };

/** `GET /api/sidebar`. */
export interface SidebarAnswer {
	buttons: SidebarButton[];
}
