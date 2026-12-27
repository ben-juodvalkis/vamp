/**
 * The sidebar's buttons on the Mac (ADR-579): the player's own list, in their
 * order, in `logs/sidebar.json`, so the iPad, a phone and the Mac share one.
 *
 * Nothing is written until the first change. Until then the list is worked
 * out afresh: from the Places ticked before there was a list
 * (`logs/places.json`), or on the owner's rig from `paths.sidebarRoot`, and
 * for anyone new one button, Live's own Sounds. Its ids are therefore made of
 * what each button is, so the first change finds the button it names.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';
import { DEVICE_PRESETS } from '$lib/config/devicePresets';
import { SIDEBAR_COLORS, type AudioButton, type AudioSetup, type DefaultPatch, type FolderPatch, type SidebarButton, type SidebarChange, type SidebarColor, type SidebarEdit } from '$lib/types/sidebar';
import { logger } from '$lib/utils/logger';
import { loadsAsInstrument } from '$lib/utils/placeKinds';
import { SIDEBAR_NAME_MAX, newAudioButton, newFolderButton } from '$lib/utils/sidebarButtons';
import type { PlaceFolder, PlaceItem } from './diskScan';
import { sourceKey, type LibrarySource } from './liveLibrary';

const TEXT_FIELDS = ['name', 'path', 'fullPath', 'type', 'kind', 'plugin', 'vendorColor', 'role', 'source', 'placePath'] as const;

function asRecord(value: unknown): Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}
const isText = (value: unknown): value is string => typeof value === 'string';
const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter(isText) : []);
const isColor = (value: unknown): value is SidebarColor => SIDEBAR_COLORS.includes(value as SidebarColor);
const isEffect = (value: unknown): value is AudioButton['effect'] => value === '' || (isText(value) && Object.hasOwn(DEVICE_PRESETS, value));
const nameOf = (value: unknown): string => (isText(value) ? value.trim().slice(0, SIDEBAR_NAME_MAX) : '');

/** `value` as a patch, holding only the known fields; null when it is not one. */
export function parsePatch(value: unknown): DefaultPatch | null {
	const v = asRecord(value);
	const patch: Record<string, unknown> = { folder: texts(v.folder) };
	for (const field of TEXT_FIELDS) if (isText(v[field])) patch[field] = v[field];
	if (v.role === null) patch.role = null;
	return ['name', 'path', 'fullPath', 'type'].every((f) => isText(patch[f])) && patch.name ? (patch as DefaultPatch) : null;
}

/** `value` as a button's folder patches, without any that are not one. */
function parseFolderPatches(value: unknown): FolderPatch[] {
	return (Array.isArray(value) ? value : []).flatMap((entry) => {
		const { path, patch: saved } = asRecord(entry);
		const patch = parsePatch(saved);
		return patch && texts(path).length ? [{ path: texts(path), patch }] : [];
	});
}

/** `value` as what an audio button slides out, without any that has no name. */
function parseChoices(value: unknown): AudioSetup[] {
	return (Array.isArray(value) ? value : []).flatMap((entry) => {
		const { name, input, effect } = asRecord(entry);
		return nameOf(name) ? [{ name: nameOf(name), input: isText(input) ? input : '', effect: isEffect(effect) ? effect : '' }] : [];
	});
}

/** `value` as a button; null when it is not one. */
export function parseButton(value: unknown): SidebarButton | null {
	const v = asRecord(value);
	const name = nameOf(v.name);
	if (!isText(v.id) || !v.id || !name) return null;
	const base = { id: v.id, name, color: isColor(v.color) ? v.color : 'grey' };
	if (v.kind === 'audio') {
		const choices = parseChoices(v.choices);
		return { ...base, kind: 'audio', input: isText(v.input) ? v.input : '', effect: isEffect(v.effect) ? v.effect : '', ...(choices.length ? { choices } : {}) };
	}
	if (v.kind !== 'folder' || !isText(v.place) || !v.place) return null;
	const folderPatches = parseFolderPatches(v.folderPatches);
	return { ...base, kind: 'folder', place: v.place, folder: texts(v.folder), patch: parsePatch(v.patch), ...(folderPatches.length ? { folderPatches } : {}), ...(v.starter === true ? { starter: true } : {}) };
}

/** `value` as a change; a string says what is wrong with it. */
export function parseSidebarChange(value: unknown): SidebarChange | string {
	const v = asRecord(value);
	if (v.op === 'keep') return { op: 'keep' };
	const before = isText(v.before) ? v.before : null;
	if (v.op === 'add') {
		const button = parseButton(v.button);
		return button ? { op: 'add', button, before } : 'button must have an id, a kind and a name';
	}
	if (!isText(v.id) || !v.id) return 'id must name a button';
	if (v.op === 'move') return { op: 'move', id: v.id, before };
	if (v.op === 'remove') return { op: 'remove', id: v.id };
	if (v.op !== 'edit') return 'op must be add, edit, move, remove or keep';

	const from = asRecord(v.set);
	const set: SidebarEdit = {};
	if ('name' in from) {
		set.name = nameOf(from.name);
		if (!set.name) return 'name must not be blank';
	}
	if ('color' in from) {
		if (!isColor(from.color)) return 'color must be one of the palette';
		set.color = from.color;
	}
	if ('folder' in from) set.folder = texts(from.folder);
	if ('patch' in from) {
		set.patch = from.patch === null ? null : parsePatch(from.patch);
		if (from.patch !== null && !set.patch) return 'patch must have a name, path, fullPath and type';
	}
	if ('folderPatches' in from) set.folderPatches = parseFolderPatches(from.folderPatches);
	if ('choices' in from) set.choices = parseChoices(from.choices);
	if ('input' in from) {
		if (!isText(from.input)) return 'input must be a name, or blank';
		set.input = from.input;
	}
	if ('effect' in from) {
		if (!isEffect(from.effect)) return 'effect must be a device Vamp knows, or blank';
		set.effect = from.effect;
	}
	return { op: 'edit', id: v.id, set };
}

// --- the file -----------------------------------------------------------------

function readJson(file: string): Record<string, unknown> | null {
	if (!existsSync(file)) return null;
	try {
		return asRecord(JSON.parse(readFileSync(file, 'utf8')));
	} catch (err) {
		logger.warn('Sidebar: a file is unreadable', { component: 'sidebar', file, err: String(err) });
		return {};
	}
}

/** When the file was last written; 0 when there is none. */
export function sidebarMtime(file: string): number {
	return statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;
}

/** The saved list; null while none is saved, or the file cannot be read. */
export function readSidebar(file: string): SidebarButton[] | null {
	const saved = readJson(file)?.buttons;
	if (!Array.isArray(saved)) return null;
	const seen = new Set<string>();
	return saved.flatMap((value) => {
		const button = parseButton(value);
		if (!button || seen.has(button.id)) return [];
		seen.add(button.id);
		return [button];
	});
}

export function writeSidebar(file: string, buttons: readonly SidebarButton[]): void {
	mkdirSync(dirname(file), { recursive: true });
	const tmp = `${file}.${process.pid}.tmp`;
	const saved = buttons.map(parseButton);
	writeFileSync(tmp, JSON.stringify({ version: 2, buttons: saved }, null, '\t') + '\n');
	renameSync(tmp, file);
}

// --- before anything is saved -----------------------------------------------------

const SOUNDS = sourceKey('category', 'Sounds');

/** What the audio button slides out on a sidebar from before the list was the player's own (ADR-578, ADR-586). */
const AUDIO_SEED = [
	{ key: 'guitar', name: 'Guitar', effect: 'guitar' },
	{ key: 'bass', name: 'Bass', effect: 'bass' },
	{ key: 'mic', name: 'Mic', effect: '' }
] as const;

const seedId = (key: string) => `f-${createHash('sha1').update(key).digest('hex').slice(0, 10)}`;

export interface SeedFrom {
	sources: readonly LibrarySource[];
	/** `place:<id>` by source key, as the catalog names it: how patches were filed before the list. */
	ids: ReadonlyMap<string, string>;
	roleOf: (source: LibrarySource) => string | null;
	/** `logs/places.json`, the ticks. */
	ticksFile: string;
	/** `logs/sidebar.json` as it was before the list: `{defaults, inputs}`. */
	sidebarFile: string;
	/** The owner's library: the Places in it are the rig's sidebar. */
	sidebarRoot: string | undefined;
}

/** The list while none is saved, and whether this Mac has ever been set up. */
export function seedSidebar({ sources, ids, roleOf, ticksFile, sidebarFile, sidebarRoot }: SeedFrom): { buttons: SidebarButton[]; firstRun: boolean } {
	const ticks = readJson(ticksFile);
	const root = sidebarRoot?.replace(/\/+$/, '');
	const ticked = new Set(ticks ? texts(ticks.ticked) : sources.filter((s) => root && s.path.startsWith(`${root}/`)).map((s) => s.key));
	if (!ticks && !ticked.size) {
		return { buttons: [{ ...newFolderButton(seedId(SOUNDS), { key: SOUNDS, name: 'Sounds', role: null }), starter: true }], firstRun: true };
	}
	const before = asRecord(readJson(sidebarFile));
	const defaults = asRecord(before.defaults);
	const inputs = asRecord(before.inputs);
	return {
		buttons: [
			...sources
				.filter((s) => ticked.has(s.key))
				.map((s) => ({ ...newFolderButton(seedId(s.key), { ...s, role: roleOf(s) }), patch: parsePatch(defaults[`place:${ids.get(s.key)}`]) })),
			{
				...newAudioButton('a-audio'),
				choices: AUDIO_SEED.map(({ key, name, effect }): AudioSetup => {
					const input = inputs[key];
					return { name, input: isText(input) ? input : '', effect };
				})
			}
		],
		firstRun: !ticks
	};
}

// --- a new user's first sound ---------------------------------------------------

/** Sounds any Live has in its Core Library, the most useful first. */
const FIRST_SOUNDS = ['Grand Piano', 'Soft Pad'];
const CORE_LIBRARY = 'pack:Core Library';

/**
 * The patch a new user's first button loads: one of `FIRST_SOUNDS`, else the
 * first instrument there is. `trees` are the catalog's top-level folders with
 * what they hold; the tap opens on the one the patch is in.
 */
export function starterPatch(trees: readonly PlaceFolder[]): DefaultPatch | null {
	let best: { item: PlaceItem; folder: string; rank: number } | null = null;
	const walk = (node: PlaceFolder, folder: string) => {
		for (const item of node.presets) {
			if (!loadsAsInstrument(item.kind) || item.installed === false) continue;
			const named = FIRST_SOUNDS.indexOf(item.name);
			const rank = (named < 0 ? FIRST_SOUNDS.length : named) * 2 + (item.source === CORE_LIBRARY ? 0 : 1);
			if (!best || rank < best.rank) best = { item, folder, rank };
		}
		for (const child of Object.values(node.folders)) walk(child, folder);
	};
	for (const tree of trees) walk(tree, tree.name);
	const found = best as { item: PlaceItem; folder: string } | null;
	return found && parsePatch({ ...found.item, role: null, folder: [found.folder] });
}
