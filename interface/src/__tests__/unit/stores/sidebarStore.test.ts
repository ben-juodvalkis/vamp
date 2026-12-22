import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/utils/logger', () => ({
	logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';
import type { Preset } from '$lib/services/adapters';

const preset = (name: string, more: Partial<Preset> = {}): Preset => ({
	name,
	path: `Warm/${name}.adg`,
	fullPath: `/lib/Bass/${name}.adg`,
	type: '.adg',
	...more
});
const saved = (name: string) => ({ ...preset(name), folder: ['Warm'] });
const answer = (settings: object) => new Response(JSON.stringify({ defaults: {}, inputs: {}, ...settings }));
const refuse = async () => new Response('', { status: 500 });

beforeEach(() => sidebarStore._resetForTests());

describe('a default patch', () => {
	it('shows at once and is sent with its folder, without its thumbnail', async () => {
		const fetchFn = vi.fn(async (_url: unknown, _init?: RequestInit) => answer({ defaults: { 'place:bass': saved('Sub') } }));
		const done = sidebarStore.setDefault('place:bass', preset('Sub', { peaks: 'xxxx' }), ['Warm'], fetchFn as typeof fetch);
		expect(sidebarStore.defaultOf('place:bass')?.name).toBe('Sub');
		await done;
		expect(JSON.parse(String(fetchFn.mock.calls[0][1]?.body))).toEqual({ place: 'place:bass', patch: saved('Sub') });
	});

	it('goes back to what it was when the Mac did not save it', async () => {
		sidebarStore._resetForTests({ defaults: { 'place:bass': saved('Sub') } });
		await expect(sidebarStore.setDefault('place:bass', preset('Moog'), [], refuse)).rejects.toThrow('500');
		expect(sidebarStore.defaultOf('place:bass')?.name).toBe('Sub');
		await expect(sidebarStore.setDefault('place:bass', null, [], refuse)).rejects.toThrow('500');
		expect(sidebarStore.defaultOf('place:bass')?.name).toBe('Sub');
	});

	it('is not undone by settings read before it was saved', async () => {
		let old!: (r: Response) => void;
		const reading = sidebarStore.refresh(() => new Promise<Response>((resolve) => (old = resolve)));
		await sidebarStore.setDefault('place:bass', preset('Sub'), [], async () => answer({ defaults: { 'place:bass': saved('Sub') } }));
		old(answer({}));
		await reading;
		expect(sidebarStore.defaultOf('place:bass')?.name).toBe('Sub');
	});
});

it("an audio button's input is saved by name, and cleared with null", async () => {
	const fetchFn = vi.fn(async (_url: unknown, init?: RequestInit) => {
		const { button, input } = JSON.parse(String(init?.body));
		return answer({ inputs: input ? { [button]: input } : {} });
	});
	await sidebarStore.setInput('guitar', '3/4', fetchFn as typeof fetch);
	expect(sidebarStore.inputOf('guitar')).toBe('3/4');
	await sidebarStore.setInput('guitar', '', fetchFn as typeof fetch);
	expect(sidebarStore.inputOf('guitar')).toBe('');
	expect(JSON.parse(String(fetchFn.mock.calls[1][1]?.body))).toEqual({ button: 'guitar', input: null });
});
