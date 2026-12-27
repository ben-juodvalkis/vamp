/**
 * The sidebar's list of buttons (ADR-579): how a change applies to it. Pure,
 * and the same on the Mac, which saves the list, as on the page, which shows
 * a change before the Mac has answered.
 */
import type { Preset } from '$lib/services/adapters/browserAdapter';
import type {
	AudioButton,
	DefaultPatch,
	FolderButton,
	FolderPatch,
	SidebarButton,
	SidebarChange,
	SidebarColor,
	SidebarEdit
} from '$lib/types/sidebar';

/** The longest name a button takes: what the narrowest sidebar can still draw. */
export const SIDEBAR_NAME_MAX = 16;

/** The color a new button takes from its folder's role. */
const ROLE_COLORS: Record<string, SidebarColor> = {
	drum: 'pink',
	perc: 'orange',
	key: 'yellow',
	inst: 'teal',
	bass: 'blue',
	synth: 'violet',
	fx: 'magenta'
};

/** A button for one of Live's folders, before the player has changed anything about it. */
export function newFolderButton(id: string, source: { key: string; name: string; role: string | null }): FolderButton {
	return {
		id,
		kind: 'folder',
		name: source.name.slice(0, SIDEBAR_NAME_MAX).trim(),
		color: (source.role && ROLE_COLORS[source.role]) || 'grey',
		place: source.key,
		folder: [],
		patch: null
	};
}

export function newAudioButton(id: string): AudioButton {
	return { id, kind: 'audio', name: 'Audio', color: 'green', input: '', effect: '' };
}

/** A new button's id. Not `crypto.randomUUID`: the iPad's page is on plain http, where Safari has none. */
export function newButtonId(): string {
	return `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function insertBefore(buttons: readonly SidebarButton[], button: SidebarButton, before: string | null | undefined): SidebarButton[] {
	const at = before ? buttons.findIndex((b) => b.id === before) : -1;
	return at < 0 ? [...buttons, button] : [...buttons.slice(0, at), button, ...buttons.slice(at)];
}

function edited(button: SidebarButton, set: SidebarEdit): SidebarButton {
	const { name = button.name, color = button.color } = set;
	if (button.kind === 'audio') {
		const { input = button.input, effect = button.effect, choices = button.choices } = set;
		return { ...button, name, color, input, effect, ...(choices ? { choices } : {}) };
	}
	const { folder = button.folder, patch = button.patch, folderPatches = button.folderPatches } = set;
	const next = { ...button, name, color, folder, patch, ...(folderPatches ? { folderPatches } : {}) };
	// Chosen by the player now: the Mac no longer fills it in.
	if ('patch' in set || 'folder' in set) delete next.starter;
	return next;
}

/** The list after `change`; the same list when it names a button that is not there. */
export function applySidebarChange(buttons: readonly SidebarButton[], change: SidebarChange): readonly SidebarButton[] {
	if (change.op === 'keep') return buttons;
	if (change.op === 'add') {
		// Sent twice (an answer lost on the way), it is still one button.
		if (buttons.some((b) => b.id === change.button.id)) return buttons;
		return insertBefore(buttons, change.button, change.before);
	}
	const button = buttons.find((b) => b.id === change.id);
	if (!button) return buttons;
	if (change.op === 'edit') return buttons.map((b) => (b === button ? edited(b, change.set) : b));
	const rest = buttons.filter((b) => b !== button);
	if (change.op === 'remove') return rest;
	return change.before === change.id ? buttons : insertBefore(rest, button, change.before);
}

/** Whether `path` is `folder` or inside it. */
export function isInside(path: readonly string[], folder: readonly string[]): boolean {
	return folder.every((name, i) => path[i] === name);
}

/** A catalog item as a button's patch: what a load needs of it, and the folder it was picked in. */
export function patchFrom(preset: Preset, folder: readonly string[]): DefaultPatch {
	const { name, path, fullPath, type, kind, plugin, vendorColor, role, source, placePath } = preset;
	return { name, path, fullPath, type, kind, plugin, vendorColor, role, source, placePath, folder: [...folder] };
}

/** Whether two folder paths are the same folder. */
export function sameFolder(a: readonly string[], b: readonly string[]): boolean {
	return a.length === b.length && isInside(a, b);
}

/** The button's folder patches with `path`'s set to `patch`; null takes it off. */
export function withFolderPatch(button: FolderButton, path: readonly string[], patch: DefaultPatch | null): FolderPatch[] {
	const rest = (button.folderPatches ?? []).filter((f) => !sameFolder(f.path, path));
	return patch ? [...rest, { path: [...path], patch }] : rest;
}
