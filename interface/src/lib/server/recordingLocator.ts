/**
 * Where a Live recording is now.
 *
 * Live records an unsaved set into a temp project
 * (`~/Music/Ableton/Live Recordings/<stamp> Temp Project/Samples/Recorded/`).
 * Saving the set moves each recording into the saved project's own
 * `Samples/Recorded/` under the same name, and starting a new set deletes the
 * temp project. A Recent entry made before the save still names the temp copy,
 * so re-picking it failed with "not a valid audio file" (2026-12-02: the
 * performance-capture Save As moved `9-Guitar Mic 0001 [2026-12-02 084524]-1.aif`
 * into `Raw Class Sessions/Erik Lee 12-2-26 Project`, then File › New deleted
 * the temp project).
 *
 * Live names a recording `<track>-<input> <take> [<date> <time>]`, so its name
 * is as good as unique; this finds the same name in any other `Samples/Recorded`
 * folder through Spotlight (exact name, ~0.1 s on the rig) and takes the newest
 * copy, which is the latest save.
 */
import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { posix } from 'node:path';
import { hasSampleExtension, isAllowedSamplePath, normalizeSamplePath } from './sampleRoots';

const RECORDED_DIR = '/Samples/Recorded/';

export type FindByName = (name: string) => Promise<string[]>;
export type MtimeOf = (path: string) => Promise<number | null>;

/** Spotlight: every indexed file named exactly `name`. Empty when mdfind fails. */
export const spotlightByName: FindByName = (name) =>
	new Promise((resolve) => {
		const query = `kMDItemFSName == "${name.replace(/(["\\])/g, '\\$1')}"`;
		execFile('mdfind', [query], { timeout: 5000 }, (err, stdout) => {
			resolve(err ? [] : stdout.split('\n').filter((l) => l.length > 0));
		});
	});

/** A file's mtime in ms, or null when it is not a file. */
export const fileMtime: MtimeOf = async (path) => {
	try {
		const s = await stat(path);
		return s.isFile() ? s.mtimeMs : null;
	} catch {
		return null;
	}
};

/**
 * The path a recording can be loaded from now: `raw` itself while it exists,
 * else the newest same-named file in another project's `Samples/Recorded`, else
 * null. Only a file under `Samples/Recorded` is ever looked for, and only an
 * allowed sample path (`sampleRoots`) is ever answered.
 */
export async function locateRecording(
	raw: string,
	{
		find = spotlightByName,
		mtimeOf = fileMtime,
		allowed = (p: string) => isAllowedSamplePath(p)
	}: { find?: FindByName; mtimeOf?: MtimeOf; allowed?: (p: string) => boolean } = {}
): Promise<string | null> {
	const path = normalizeSamplePath(raw);
	if (!path || !hasSampleExtension(path)) return null;
	if (allowed(path) && (await mtimeOf(path)) !== null) return path;
	// The gate cannot pass a deleted temp recording: what made its folder a
	// Live project went with it. Nothing at `path` is opened or reported, so
	// it need only name a recording; the copy answered must pass the gate.
	if (!path.includes(RECORDED_DIR)) return null;

	const name = posix.basename(path);
	let best: { path: string; mtime: number } | null = null;
	for (const candidate of await find(name)) {
		const c = normalizeSamplePath(candidate);
		if (!c || c === path || posix.basename(c) !== name || !c.includes(RECORDED_DIR)) continue;
		if (!allowed(c)) continue;
		const mtime = await mtimeOf(c);
		if (mtime !== null && (!best || mtime > best.mtime)) best = { path: c, mtime };
	}
	return best?.path ?? null;
}
