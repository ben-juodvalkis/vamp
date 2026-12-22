import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/utils/logger', () => ({
	logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

import { quickSoundsStore } from '$lib/stores/v6/quickSoundsStore.svelte';
import { recentInstrumentsStore } from '$lib/stores/v6/recentInstrumentsStore.svelte';
import type { Preset } from '$lib/services/adapters';

const preset = (name: string, more: Partial<Preset> = {}): Preset => ({
	name,
	path: `Bass/${name}.adg`,
	fullPath: `/lib/Bass/${name}.adg`,
	type: '.adg',
	...more
});
const answer = (places: unknown) => new Response(JSON.stringify({ places }));
const names = (place: string) => quickSoundsStore.sounds(place).map((s) => s.name);

beforeEach(() => {
	quickSoundsStore._resetForTests();
	recentInstrumentsStore.clear();
});

describe('what a tap chooses from', () => {
	it('is the last sound from the Place until one is starred, then the stars', async () => {
		expect(names('place:bass')).toEqual([]);
		recentInstrumentsStore.addInstrument(preset('Sub', { role: 'bass' }), 'place:bass');
		recentInstrumentsStore.addInstrument(preset('Kit'), 'place:drum');
		expect(quickSoundsStore.sounds('place:bass')).toMatchObject([{ name: 'Sub', role: 'bass' }]);
		await quickSoundsStore.toggle('place:bass', preset('Moog'), async () => answer({ 'place:bass': [preset('Moog')] }));
		expect(names('place:bass')).toEqual(['Moog']);
		expect(names('place:drum')).toEqual(['Kit']);
	});

	it('remembers a Place however many sounds another one has loaded since', () => {
		recentInstrumentsStore.addInstrument(preset('Kit'), 'place:drum');
		for (let i = 0; i < 40; i++) recentInstrumentsStore.addInstrument(preset(`Bass ${i}`), 'place:bass');
		expect(names('place:drum')).toEqual(['Kit']);
		expect(recentInstrumentsStore.items).toHaveLength(21);
	});
});

describe('starring', () => {
	it('shows at once and sends the sound without its thumbnail', async () => {
		const fetchFn = vi.fn(async (_url: unknown, _init?: RequestInit) => answer({ 'place:bass': [preset('Sub')] }));
		const saved = quickSoundsStore.toggle('place:bass', preset('Sub', { peaks: 'xxxx' }), fetchFn as typeof fetch);
		expect(quickSoundsStore.starIndex('place:bass', preset('Sub'))).toBe(0);
		await saved;
		const body = JSON.parse(String(fetchFn.mock.calls[0][1]?.body));
		expect(body).toEqual({ place: 'place:bass', sound: preset('Sub'), starred: true });
	});

	it('takes the star back when the Mac did not save it', async () => {
		const refuse = async () => new Response('', { status: 500 });
		await expect(quickSoundsStore.toggle('place:bass', preset('Sub'), refuse)).rejects.toThrow('500');
		expect(quickSoundsStore.starCount('place:bass')).toBe(0);
	});

	it('ignores a list read before the star was saved', async () => {
		let old!: (r: Response) => void;
		const reading = quickSoundsStore.refresh(() => new Promise<Response>((resolve) => (old = resolve)));
		await quickSoundsStore.toggle('place:bass', preset('Sub'), async () => answer({ 'place:bass': [preset('Sub')] }));
		old(answer({}));
		await reading;
		expect(quickSoundsStore.starCount('place:bass')).toBe(1);
	});
});
