/**
 * `GET /api/sidebar` — `{buttons}`, the sidebar's own list (ADR-579).
 * `PUT /api/sidebar` with one `SidebarChange` (`{"op": "move", "id": …,
 * "before": …}`) — make it and save it; answers the new list. Every other
 * page hears of it as a `sidebar` event on `/api/places/events`.
 */
import { json, type RequestHandler } from '@sveltejs/kit';
import { placesService } from '$lib/server/places/service';
import { parseSidebarChange } from '$lib/server/places/sidebar';
import type { SidebarAnswer, SidebarButton } from '$lib/types/sidebar';

const answer = (buttons: SidebarButton[]) => json({ buttons } satisfies SidebarAnswer, { headers: { 'cache-control': 'no-store' } });
const refuse = (detail: string) => json({ ok: false, code: 'bad-request', detail }, { status: 400 });

export const GET: RequestHandler = () => answer(placesService().sidebar());

export const PUT: RequestHandler = async ({ request }) => {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return refuse('body must be JSON');
	}
	const change = parseSidebarChange(body);
	return typeof change === 'string' ? refuse(change) : answer(placesService().changeSidebar(change));
};
