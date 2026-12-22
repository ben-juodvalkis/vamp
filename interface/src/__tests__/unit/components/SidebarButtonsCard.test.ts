/** Settings → Library's sidebar buttons: the default patches (ADR-577) and the audio inputs (ADR-578). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/services/audioInputs', () => ({ fetchAudioInputs: vi.fn() }));
vi.mock('$lib/utils/logger', () => ({
	logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import SidebarButtonsCard from '$lib/components/v6/settings/SidebarButtonsCard.svelte';
import { fetchAudioInputs } from '$lib/services/audioInputs';
import { clearPlacesIndexCache } from '$lib/services/adapters/placesAdapter';
import { browserModeStore } from '$lib/stores/v6/browserModeStore.svelte';
import { settingsStore } from '$lib/stores/v6/settingsStore.svelte';
import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';

const place = (id: string, name: string, kinds: object, more = {}) => ({ id, name, path: '', icon: '', role: id, file: `${id}.json`, totalItems: 2, kinds, ...more });
const SUB = { name: 'Sub', path: 'Sub.adg', fullPath: '/lib/Sub.adg', type: '.adg', folder: [] };
let saved: { defaults: Record<string, unknown>; inputs: Record<string, string> };
let refuse = false;

beforeEach(() => {
	clearPlacesIndexCache();
	refuse = false;
	saved = { defaults: { 'place:bass': SUB }, inputs: { mic: '9' } };
	sidebarStore._resetForTests();
	settingsStore.openSettings('places');
	vi.mocked(fetchAudioInputs).mockResolvedValue(['1/2', '3/4']);
	vi.stubGlobal('fetch', async (url: unknown, init?: RequestInit) => {
		if (String(url).includes('index.json')) {
			const places = [
				place('drum', 'Drum', { 'drum-rack': 2 }), place('bass', 'Bass', { instrument: 2 }),
				place('loops', 'Loops', { sample: 2 }), place('fx', 'Effects', { instrument: 1 }, { hidden: true })
			];
			return Response.json({ metadata: { version: 1 }, places, aliases: {} });
		}
		if (init?.method === 'PUT') {
			if (refuse) return new Response('', { status: 500 });
			const { place: id, button, input } = JSON.parse(String(init.body));
			if (button) saved.inputs[button] = input;
			else delete saved.defaults[id];
		}
		return Response.json(saved);
	});
});
afterEach(() => {
	cleanup();
	settingsStore.closeSettings();
	browserModeStore.pickingDefault = false;
	browserModeStore.isPersistent = false;
	vi.unstubAllGlobals();
});

describe('default patches', () => {
	it('lists the rail Places that hold an instrument, each with its default', async () => {
		const { container } = render(SidebarButtonsCard);
		await vi.waitFor(() => expect(screen.queryByText('Sub')).not.toBeNull());
		expect([...container.querySelectorAll('[data-default-place]')].map((r) => r.getAttribute('data-default-place'))).toEqual(['place:drum', 'place:bass']);
	});

	it('Choose leaves Settings for the browser on that Place', async () => {
		render(SidebarButtonsCard);
		await fireEvent.click(await screen.findByLabelText('Choose Drum’s default'));
		expect(settingsStore.open).toBe(false);
		expect(browserModeStore.pickingDefault).toBe(true);
		expect(browserModeStore.defaultPickRequest).toEqual({ place: 'place:drum' });
	});

	it('Clear takes a default off, and says when the Mac did not save it', async () => {
		render(SidebarButtonsCard);
		refuse = true;
		await fireEvent.click(await screen.findByLabelText('Clear Bass’s default'));
		await vi.waitFor(() => expect(screen.getByRole('alert').textContent).toContain('500'));
		expect(screen.queryByText('Sub')).not.toBeNull();
		refuse = false;
		await fireEvent.click(screen.getByLabelText('Clear Bass’s default'));
		await vi.waitFor(() => expect(screen.queryByText('Sub')).toBeNull());
	});
});

describe('audio inputs', () => {
	const menu = (container: Element, button: string) => container.querySelector<HTMLSelectElement>(`[data-audio-input="${button}"]`)!;

	it("offers Live's names, and the saved one Live does not list now", async () => {
		const { container } = render(SidebarButtonsCard);
		await vi.waitFor(() => expect(menu(container, 'guitar').options).toHaveLength(3));
		await vi.waitFor(() => expect(menu(container, 'mic').value).toBe('9'));
		await fireEvent.change(menu(container, 'guitar'), { target: { value: '3/4' } });
		await vi.waitFor(() => expect(saved.inputs.guitar).toBe('3/4'));
	});

	it('says why there are none', async () => {
		vi.mocked(fetchAudioInputs).mockResolvedValue([]);
		render(SidebarButtonsCard);
		await vi.waitFor(() => expect(screen.queryByText(/this set has none/)).not.toBeNull());
		cleanup();
		vi.mocked(fetchAudioInputs).mockResolvedValue(null);
		render(SidebarButtonsCard);
		await vi.waitFor(() => expect(screen.queryByText(/restart it once/)).not.toBeNull());
	});
});
