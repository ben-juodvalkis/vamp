/** The folders the sidebar's setup offers (ADR-579). */
import { describe, expect, it } from 'vitest';
import { sourceGroups, sourceLine } from '$lib/components/v6/settings/sidebarSources';
import type { PlacesSource } from '$lib/services/placesLive';

const source = (kind: PlacesSource['kind'], name: string, path = '', more: Partial<PlacesSource> = {}): PlacesSource => ({
	key: `${kind}:${path || name}`, kind, name, path, icon: '', present: true, inSidebar: false, id: null, role: null, totalItems: null, ...more
});
const SOURCES = [
	source('category', 'Sounds'),
	source('category', 'Packs'),
	source('place', 'Drum', '/Music/Sidebar/Drum'),
	source('place', '-------', '/Music/-------'),
	source('place', 'Gone', '/Volumes/Away/Gone', { present: false }),
	source('user-library', 'User Library', '/Music/User Library')
];
const listed = (find?: string) => sourceGroups(SOURCES, find).map((g) => [g.title, ...g.sources.map((s) => s.name)]);

describe('what is offered', () => {
	it('is the player’s own folders first, without those not on this Mac or that only divide Live’s list', () => {
		expect(listed()).toEqual([
			['From your Places in Live', 'Drum', 'User Library'],
			['Live’s own', 'Sounds', 'Packs']
		]);
	});

	it('is found by name or by where it is', () => {
		expect(listed('SIDEBAR')).toEqual([['From your Places in Live', 'Drum']]);
		expect(listed('pack')).toEqual([['Live’s own', 'Packs']]);
		expect(listed('zzz')).toEqual([]);
	});
});

it('a folder’s line says how often it is in the sidebar, else which folder it is in', () => {
	const [sounds, , drum] = SOURCES;
	expect([0, 1, 2].map((uses) => sourceLine(drum, uses))).toEqual(['In Sidebar', 'In the sidebar. Tap for another', 'In the sidebar 2 times']);
	expect(sourceLine(sounds, 0)).toBe('');
});
