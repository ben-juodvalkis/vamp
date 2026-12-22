/** The sidebar's buttons on the page (ADR-579): shown at once, saved in order, taken back when the Mac refuses. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/utils/logger', () => ({
	logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';
import { v3ErrorBannerStore } from '$lib/stores/v6/v3ErrorBannerStore.svelte';
import type { SidebarButton, SidebarChange } from '$lib/types/sidebar';
import { applySidebarChange, newAudioButton, newFolderButton } from '$lib/utils/sidebarButtons';

const folder = (id: string, name: string) => newFolderButton(id, { key: `place:/lib/${name}`, name, role: null });
const DRUM = folder('d', 'Drum');
const BASS = folder('b', 'Bass');

/** The Mac: its own list, every change it was sent, and a gate that holds its answers. */
let mac: { buttons: readonly SidebarButton[]; got: SidebarChange[]; refuses: number; gate: Promise<void> };
const names = () => sidebarStore.buttons.map((b) => b.name);
const settled = () => vi.waitFor(() => expect(sidebarStore.buttons).toEqual(mac.buttons));

beforeEach(() => {
	mac = { buttons: [DRUM, BASS], got: [], refuses: 0, gate: Promise.resolve() };
	sidebarStore._resetForTests([DRUM, BASS]);
	v3ErrorBannerStore.clear();
	vi.stubGlobal('fetch', async (_url: unknown, init?: RequestInit) => {
		const change = init?.method === 'PUT' ? (JSON.parse(String(init.body)) as SidebarChange) : null;
		if (change) mac.got.push(change);
		await mac.gate;
		if (change && mac.refuses-- > 0) return new Response('', { status: 500 });
		if (change) mac.buttons = applySidebarChange(mac.buttons, change);
		return Response.json({ buttons: mac.buttons });
	});
});
afterEach(() => vi.unstubAllGlobals());

describe('a change', () => {
	it('shows before the Mac has answered, and what the Mac answers is what stays', async () => {
		sidebarStore.change({ op: 'move', id: 'b', before: 'd' });
		expect(names()).toEqual(['Bass', 'Drum']);
		mac.buttons = [...mac.buttons, newAudioButton('from-the-phone')];
		await settled();
		expect(names()).toEqual(['Bass', 'Drum', 'Audio']);
	});

	it('is sent one at a time, in order, and what is typed meanwhile goes as one', async () => {
		let open!: () => void;
		mac.gate = new Promise((resolve) => (open = resolve));
		sidebarStore.change({ op: 'edit', id: 'd', set: { name: 'K' } });
		for (const name of ['Ki', 'Kit', 'Kits']) sidebarStore.change({ op: 'edit', id: 'd', set: { name } });
		sidebarStore.change({ op: 'edit', id: 'd', set: { color: 'pink' } });
		sidebarStore.change({ op: 'remove', id: 'b' });
		expect(names()).toEqual(['Kits']);
		expect(mac.got).toHaveLength(1);
		open();
		await settled();
		expect(mac.got).toEqual([
			{ op: 'edit', id: 'd', set: { name: 'K' } },
			{ op: 'edit', id: 'd', set: { name: 'Kits', color: 'pink' } },
			{ op: 'remove', id: 'b' }
		]);
		expect(sidebarStore.buttons).toMatchObject([{ name: 'Kits', color: 'pink' }]);
	});

	it('the Mac refuses is taken back and said, and the next one still goes', async () => {
		mac.refuses = 1;
		sidebarStore.change({ op: 'remove', id: 'd' });
		sidebarStore.change({ op: 'edit', id: 'b', set: { name: 'Low' } });
		expect(names()).toEqual(['Low']);
		await settled();
		expect(names()).toEqual(['Drum', 'Low']);
		expect(v3ErrorBannerStore.banner?.code).toBe('sidebar-not-saved');
	});
});

it('is not undone by a list read before it was saved', async () => {
	let answer!: (r: Response) => void;
	const fetchMac = globalThis.fetch;
	vi.stubGlobal('fetch', () => new Promise<Response>((resolve) => (answer = resolve)));
	const reading = sidebarStore.refresh();
	vi.stubGlobal('fetch', fetchMac);
	sidebarStore.change({ op: 'remove', id: 'd' });
	await settled();
	answer(Response.json({ buttons: [DRUM, BASS] }));
	await reading;
	expect(names()).toEqual(['Bass']);
});

it('keeping the list as it stands says when the Mac did not save it', async () => {
	await sidebarStore.keep();
	expect(mac.got).toEqual([{ op: 'keep' }]);
	mac.refuses = 1;
	await expect(sidebarStore.keep()).rejects.toThrow('500');
});

it('a tap’s patch is the button’s, unless its file is not there', () => {
	const patch = { name: 'Sub', path: 'Sub.adg', fullPath: '/lib/Bass/Sub.adg', type: '.adg', folder: [] };
	sidebarStore._resetForTests([{ ...BASS, patch }, { ...DRUM, patch: { ...patch, missing: true } }, newAudioButton('a')]);
	expect(['b', 'd', 'a', null].map((id) => sidebarStore.patchOf(id)?.name)).toEqual(['Sub', undefined, undefined, undefined]);
	expect(sidebarStore.usesOf(BASS.place)).toBe(1);
});
