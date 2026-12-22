/**
 * What the player has set for the sidebar's buttons: each Place's default
 * patch (ADR-577) and each audio button's input (ADR-578). On the Mac, in
 * `logs/sidebar.json`, so the iPad, a phone and the Mac share them.
 *
 * A change names one button and is applied here to what is on disk, so two
 * devices setting different ones cannot undo each other.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute } from 'node:path';
import { logger } from '$lib/utils/logger';
import { AUDIO_BUTTONS, type AudioButton, type DefaultPatch, type SidebarSettings } from '$lib/types/sidebar';

const TEXT_FIELDS = ['name', 'path', 'fullPath', 'type', 'kind', 'plugin', 'vendorColor', 'role', 'source', 'placePath'] as const;

function asRecord(value: unknown): Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** `value` as a patch, holding only the known fields; null when it is not one. */
export function parsePatch(value: unknown): DefaultPatch | null {
	const v = asRecord(value);
	const patch: Record<string, unknown> = {
		folder: Array.isArray(v.folder) ? v.folder.filter((f) => typeof f === 'string') : []
	};
	for (const field of TEXT_FIELDS) {
		if (typeof v[field] === 'string') patch[field] = v[field];
	}
	if (v.role === null) patch.role = null;
	return ['name', 'path', 'fullPath', 'type'].every((f) => typeof patch[f] === 'string') && patch.name
		? (patch as DefaultPatch)
		: null;
}

export function isAudioButton(value: unknown): value is AudioButton {
	return AUDIO_BUTTONS.includes(value as AudioButton);
}

/** Everything saved, whether or not a patch's file is there now. An unreadable file reads as nothing set. */
export function readSidebar(file: string): SidebarSettings {
	if (!existsSync(file)) return { defaults: {}, inputs: {} };
	try {
		const saved = asRecord(JSON.parse(readFileSync(file, 'utf8')));
		return {
			defaults: Object.fromEntries(
				Object.entries(asRecord(saved.defaults)).flatMap(([place, value]) => {
					const patch = parsePatch(value);
					return patch ? [[place, patch]] : [];
				})
			),
			inputs: Object.fromEntries(
				Object.entries(asRecord(saved.inputs)).filter(([button, name]) => isAudioButton(button) && typeof name === 'string' && name)
			)
		};
	} catch (err) {
		logger.warn('Sidebar settings are unreadable', { component: 'sidebarSettings', file, err: String(err) });
		return { defaults: {}, inputs: {} };
	}
}

/**
 * What the buttons can use now: a patch whose file is gone (deleted, or on a
 * drive that is not plugged in) is left out of the answer and kept on disk.
 */
export function listSidebar(file: string, exists: (path: string) => boolean = existsSync): SidebarSettings {
	const { defaults, inputs } = readSidebar(file);
	return {
		defaults: Object.fromEntries(Object.entries(defaults).filter(([, p]) => !isAbsolute(p.fullPath) || exists(p.fullPath))),
		inputs
	};
}

function save(file: string, next: SidebarSettings): void {
	mkdirSync(dirname(file), { recursive: true });
	const tmp = `${file}.${process.pid}.tmp`;
	writeFileSync(tmp, JSON.stringify(next, null, '\t') + '\n');
	renameSync(tmp, file);
}

/** Set a Place's default patch; null takes it off. */
export function setDefaultPatch(file: string, place: string, patch: DefaultPatch | null): void {
	const { defaults, inputs } = readSidebar(file);
	delete defaults[place];
	save(file, { defaults: patch ? { ...defaults, [place]: patch } : defaults, inputs });
}

/** Set an audio button's input; null leaves its tracks on Live's own default. */
export function setButtonInput(file: string, button: AudioButton, input: string | null): void {
	const { defaults, inputs } = readSidebar(file);
	delete inputs[button];
	save(file, { defaults, inputs: input ? { ...inputs, [button]: input } : inputs });
}
