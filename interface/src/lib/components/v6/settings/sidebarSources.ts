/**
 * The folders the sidebar's setup offers (ADR-579): everything Live's own
 * browser lists and Vamp can read, the user's Places first.
 */
import type { PlacesSource } from '$lib/services/placesLive';

export interface SourceGroup {
	title: string;
	sources: PlacesSource[];
}

const isLives = (s: PlacesSource) => s.kind === 'category' || s.kind === 'collection';

function matches(s: PlacesSource, find: string): boolean {
	const q = find.trim().toLowerCase();
	return !q || s.name.toLowerCase().includes(q) || s.path.toLowerCase().includes(q);
}

/** A row of dashes and the like: a folder that only divides the list in Live. */
const isDivider = (s: PlacesSource) => !/[\p{L}\p{N}]/u.test(s.name);

/** The folders that match `find`, by name or path, in Live's order; empty groups left out. */
export function sourceGroups(sources: readonly PlacesSource[], find = ''): SourceGroup[] {
	const shown = sources.filter((s) => s.present && !isDivider(s) && matches(s, find));
	return [
		{ title: 'From your Places in Live', sources: shown.filter((s) => !isLives(s)) },
		{ title: 'Live’s own', sources: shown.filter(isLives) }
	].filter((g) => g.sources.length);
}

/**
 * What a folder's row says under its name: how often it is in the sidebar,
 * else the folder a Place is in, which tells two of one name apart.
 */
export function sourceLine(s: PlacesSource, uses: number): string {
	if (uses) return uses === 1 ? 'In the sidebar. Tap for another' : `In the sidebar ${uses} times`;
	const parent = s.kind === 'place' ? s.path.split('/').filter(Boolean).at(-2) : undefined;
	return parent ? `In ${parent}` : '';
}
