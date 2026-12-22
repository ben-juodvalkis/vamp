/**
 * `GET /api/quick-sounds` — each Place's starred sounds, in order (ADR-577).
 * `PUT /api/quick-sounds {"place": "place:bass", "sound": {…}, "starred": true}`
 * — star one sound or take its star off; answers the new lists. See
 * `$lib/server/quickSounds`.
 */
import { json, type RequestHandler } from '@sveltejs/kit';
import { join } from 'node:path';
import { listQuickSounds, parseSound, starQuickSound } from '$lib/server/quickSounds';
import { dataDir } from '$lib/server/runtimeConfig';

const NO_STORE = { 'cache-control': 'no-store' };
const file = () => join(dataDir('logs'), 'quick-sounds.json');
const answer = () => json({ places: listQuickSounds(file()) }, { headers: NO_STORE });
const refuse = (detail: string) => json({ ok: false, code: 'bad-request', detail }, { status: 400 });

export const GET: RequestHandler = () => answer();

export const PUT: RequestHandler = async ({ request }) => {
	let body: { place?: unknown; sound?: unknown; starred?: unknown } | null;
	try {
		body = await request.json();
	} catch {
		return refuse('body must be JSON');
	}
	const sound = parseSound(body?.sound);
	if (typeof body?.place !== 'string' || !body.place.startsWith('place:')) return refuse('place must be a rail id');
	if (!sound) return refuse('sound must have a name, path, fullPath and type');
	if (typeof body.starred !== 'boolean') return refuse('starred must be true or false');
	starQuickSound(file(), body.place, sound, body.starred);
	return answer();
};
