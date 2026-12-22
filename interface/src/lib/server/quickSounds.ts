/**
 * The starred sounds of each Place (ADR-577), on the Mac in
 * `logs/quick-sounds.json` so the iPad, a phone and the Mac share one list.
 *
 * A star is one change to one Place, applied here to what is on disk, so two
 * devices starring at once cannot drop each other's.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute } from 'node:path';
import { logger } from '$lib/utils/logger';
import type { QuickSound, QuickSounds } from '$lib/types/quickSounds';

const TEXT_FIELDS = ['name', 'path', 'fullPath', 'type', 'kind', 'plugin', 'vendorColor', 'role', 'source', 'placePath'] as const;

/** `value` as a sound (`fullPath` is what tells two apart), holding only the known fields; null when it is not one. */
export function parseSound(value: unknown): QuickSound | null {
	if (value === null || typeof value !== 'object') return null;
	const v = value as Record<string, unknown>;
	const sound: Record<string, unknown> = {};
	for (const field of TEXT_FIELDS) {
		if (typeof v[field] === 'string') sound[field] = v[field];
	}
	if (v.role === null) sound.role = null;
	return ['name', 'path', 'fullPath', 'type'].every((f) => typeof sound[f] === 'string') && sound.name
		? (sound as QuickSound)
		: null;
}

/** Everything saved, whether or not its file is there now. An unreadable file reads as nothing starred. */
export function readQuickSounds(file: string): QuickSounds {
	if (!existsSync(file)) return {};
	try {
		const places = (JSON.parse(readFileSync(file, 'utf8')) as { places?: unknown }).places;
		if (places === null || typeof places !== 'object') return {};
		return Object.fromEntries(
			Object.entries(places as Record<string, unknown>).map(([place, sounds]) => [
				place,
				(Array.isArray(sounds) ? sounds : []).map(parseSound).filter((s): s is QuickSound => !!s)
			])
		);
	} catch (err) {
		logger.warn('Quick sounds: the saved list is unreadable', { component: 'quickSounds', file, err: String(err) });
		return {};
	}
}

/**
 * The saved sounds a tap can load: one whose file is gone (deleted, or on a
 * drive that is not plugged in) is left out of the answer and kept on disk.
 */
export function listQuickSounds(file: string, exists: (path: string) => boolean = existsSync): QuickSounds {
	return Object.fromEntries(
		Object.entries(readQuickSounds(file)).map(([place, sounds]) => [
			place,
			sounds.filter((s) => !isAbsolute(s.fullPath) || exists(s.fullPath))
		])
	);
}

/** Star a sound (last on its Place's list) or take its star off. */
export function starQuickSound(file: string, place: string, sound: QuickSound, starred: boolean): void {
	const saved = readQuickSounds(file);
	const list = saved[place] ?? [];
	const others = list.filter((s) => s.fullPath !== sound.fullPath);
	// Starring a starred sound again keeps its place on the list.
	if (starred && others.length < list.length) return;
	const next: QuickSounds = { ...saved, [place]: starred ? [...others, sound] : others };
	mkdirSync(dirname(file), { recursive: true });
	const tmp = `${file}.${process.pid}.tmp`;
	writeFileSync(tmp, JSON.stringify({ places: next }, null, '\t') + '\n');
	renameSync(tmp, file);
}
