/**
 * `/api/recording-path?path=<abs>` — where a Live recording can be loaded
 * from now (`$lib/server/recordingLocator`): the path itself while it exists,
 * else the same-named recording in the project the set was saved to.
 *
 * - 200 `{ ok: true, path, moved }`
 * - 404 `{ ok: false }` — gone, and no saved copy found
 * - 400 — no absolute path given
 *
 * Paths outside the sample library and Live projects answer 404, as missing,
 * through the same `sampleRoots` gate as `/api/sample-peaks`.
 */
import { error, json, type RequestHandler } from '@sveltejs/kit';
import { locateRecording } from '$lib/server/recordingLocator';
import { normalizeSamplePath } from '$lib/server/sampleRoots';

export const GET: RequestHandler = async ({ url }) => {
	const raw = url.searchParams.get('path');
	const path = normalizeSamplePath(raw);
	if (!path) throw error(400, 'path must be absolute');
	const found = await locateRecording(path);
	if (!found) return json({ ok: false }, { status: 404, headers: { 'cache-control': 'no-store' } });
	return json({ ok: true, path: found, moved: found !== path }, { headers: { 'cache-control': 'no-store' } });
};
