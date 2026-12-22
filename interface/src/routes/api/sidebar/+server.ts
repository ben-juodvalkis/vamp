/**
 * `GET /api/sidebar` — `{defaults, inputs}`: each Place's default patch
 * (ADR-577) and each audio button's input (ADR-578).
 * `PUT /api/sidebar {"place": "place:bass", "patch": {…} | null}` or
 * `{"button": "guitar", "input": "3/4" | null}` — set one, or clear it with
 * null; answers the new settings. See `$lib/server/sidebarSettings`.
 */
import { json, type RequestHandler } from '@sveltejs/kit';
import { join } from 'node:path';
import { isAudioButton, listSidebar, parsePatch, setButtonInput, setDefaultPatch } from '$lib/server/sidebarSettings';
import { dataDir } from '$lib/server/runtimeConfig';

const NO_STORE = { 'cache-control': 'no-store' };
const file = () => join(dataDir('logs'), 'sidebar.json');
const answer = () => json(listSidebar(file()), { headers: NO_STORE });
const refuse = (detail: string) => json({ ok: false, code: 'bad-request', detail }, { status: 400 });

export const GET: RequestHandler = () => answer();

export const PUT: RequestHandler = async ({ request }) => {
	let body: { place?: unknown; patch?: unknown; button?: unknown; input?: unknown } | null;
	try {
		body = await request.json();
	} catch {
		return refuse('body must be JSON');
	}
	if (body?.button !== undefined) {
		if (!isAudioButton(body.button)) return refuse('button must be guitar, bass or mic');
		if (body.input !== null && (typeof body.input !== 'string' || !body.input)) return refuse('input must be a name or null');
		setButtonInput(file(), body.button, body.input);
		return answer();
	}
	if (typeof body?.place !== 'string' || !body.place.startsWith('place:')) return refuse('place must be a rail id');
	const patch = body.patch === null ? null : parsePatch(body.patch);
	if (body.patch !== null && !patch) return refuse('patch must have a name, path, fullPath and type');
	setDefaultPatch(file(), body.place, patch);
	return answer();
};
