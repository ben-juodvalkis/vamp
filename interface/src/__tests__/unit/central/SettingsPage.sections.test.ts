/**
 * Settings' sections (plan.md §11, ADR-534): a sidebar of Recording,
 * Controllers, Sidebar, Grooves, Connection and Integrations, with Setup ahead of them
 * on a first run. Each section is a tab panel that stays mounted while
 * hidden; the page remembers where it was left, and a narrow window shows the
 * list or one section. A first run ends with Finish setup (which saves) or
 * Set up later (which does not), and the checklist is still there after a
 * change to the browser's sidebar has saved something on the Mac (ADR-579).
 */

import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';

vi.mock('$lib/api/simpleClient', () => ({ send: vi.fn() }));
vi.mock('$lib/api/simpleClient.js', () => ({ send: vi.fn() }));
vi.mock('$lib/utils/logger', () => ({
	logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

import { render, cleanup, fireEvent, waitFor, within } from '@testing-library/svelte';
import SettingsPage from '$lib/components/v6/settings/SettingsPage.svelte';
import { settingsStore } from '$lib/stores/v6/settingsStore.svelte';
import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';
import type { PlacesListing } from '$lib/services/placesLive';
import { newFolderButton } from '$lib/utils/sidebarButtons';

const listing = (firstRun = false): PlacesListing => {
	return {
		firstRun,
		version: 1,
		m4lDevices: { path: '/repo/Vamp Devices', place: null, exact: false },
		source: 'index',
		indexState: { ok: true, note: '', file: null },
		libraryCfg: null,
		sources: []
	};
};
const SOUNDS = newFolderButton('s', { key: 'category:Sounds', name: 'Sounds', role: null });

/** A Mac answering what Settings asks of it. `saves` records every change to the sidebar. */
function fakeMac(answer = listing()) {
	const saves: object[] = [];
	const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
		if (url.endsWith('/api/places/list')) return Response.json(answer);
		if (url.endsWith('/api/sidebar')) {
			if (init?.method === 'PUT') {
				saves.push(JSON.parse(String(init.body)));
				answer = { ...answer, firstRun: false };
			}
			return Response.json({ buttons: [SOUNDS] });
		}
		if (url.endsWith('/api/network'))
			return Response.json({ hostname: 'studio.local', addresses: [{ ip: '192.168.100.1', kind: 'usb-c', iface: 'en7' }] });
		return new Response('', { status: 404 });
	});
	vi.stubGlobal('fetch', fetchFn);
	return { saves };
}

const panel = (container: HTMLElement, id: string) => container.querySelector<HTMLElement>(`#set-panel-${id}`)!;

beforeEach(() => {
	settingsStore.section = 'recording';
	sidebarStore._resetForTests([SOUNDS]);
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	settingsStore.closeSettings();
	settingsStore.firstRun = false;
	settingsStore.section = 'recording';
});

describe('Settings sections', () => {
	it('opens on Recording, and a tab shows its own section alone, named in the head', async () => {
		fakeMac();
		const { getByRole, container } = render(SettingsPage);
		expect(getByRole('tab', { name: /Recording/ }).getAttribute('aria-selected')).toBe('true');
		expect(panel(container, 'recording').hidden).toBe(false);
		expect(panel(container, 'grooves').hidden).toBe(true);
		expect(getByRole('heading', { level: 2 }).textContent).toContain('Recording');

		await fireEvent.click(getByRole('tab', { name: /Grooves/ }));
		expect(getByRole('tab', { name: /Grooves/ }).getAttribute('aria-selected')).toBe('true');
		expect(panel(container, 'grooves').hidden).toBe(false);
		expect(panel(container, 'recording').hidden).toBe(true);
		expect(settingsStore.section).toBe('grooves');
		expect(getByRole('heading', { level: 2 }).textContent).toContain('Grooves');
	});

	it('groups the tabs as Play, Browse and System, in that order', () => {
		fakeMac();
		const { getAllByRole, container } = render(SettingsPage);
		expect(getAllByRole('tab').map((t) => t.dataset.tab)).toEqual([
			'recording',
			'controllers',
			'sidebar',
			'grooves',
			'connection',
			'integrations'
		]);
		expect([...container.querySelectorAll('.set-nav-heading')].map((h) => h.textContent)).toEqual(['Play', 'Browse', 'System']);
	});

	it('moves between tabs with the arrow keys', async () => {
		fakeMac();
		const { getByRole } = render(SettingsPage);
		const list = getByRole('tablist');
		await fireEvent.keyDown(list, { key: 'ArrowDown' });
		expect(settingsStore.section).toBe('controllers');
		await fireEvent.keyDown(list, { key: 'End' });
		expect(settingsStore.section).toBe('integrations');
		await fireEvent.keyDown(list, { key: 'ArrowDown' });
		expect(settingsStore.section).toBe('recording');
	});

	it('on a narrow window, the back button shows the list and a tab shows its section', async () => {
		fakeMac();
		const { getByRole, container } = render(SettingsPage);
		const page = container.querySelector<HTMLElement>('[data-debug="settings-page"]')!;
		expect(page.dataset.narrow).toBe('panel');
		await fireEvent.click(container.querySelector<HTMLElement>('[data-debug="settings-back"]')!);
		expect(page.dataset.narrow).toBe('list');
		await fireEvent.click(getByRole('tab', { name: /Grooves/ }));
		expect(page.dataset.narrow).toBe('panel');
		expect(settingsStore.section).toBe('grooves');
	});

	it('the theme is chosen at the sidebar’s foot', () => {
		fakeMac();
		const { getByRole } = render(SettingsPage);
		const themes = within(getByRole('group', { name: 'Theme' })).getAllByRole('button');
		expect(themes.map((b) => b.textContent?.trim())).toEqual(['Light', 'Dark', 'Auto']);
		expect(themes.filter((b) => b.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
	});

	it('reopens where it was left', async () => {
		fakeMac();
		settingsStore.section = 'connection';
		const { getByRole } = render(SettingsPage);
		expect(getByRole('tab', { name: /Connection/ }).getAttribute('aria-selected')).toBe('true');
	});

	it('shows no Setup tab once the Mac has saved something', () => {
		fakeMac();
		const { queryByRole } = render(SettingsPage);
		expect(queryByRole('tab', { name: /Setup/ })).toBeNull();
	});

	it('names the Mac’s address for the iPad, never the page’s localhost', async () => {
		fakeMac();
		const { container } = render(SettingsPage);
		await waitFor(() => expect(panel(container, 'connection').textContent).toContain('http://192.168.100.1'));
		expect(panel(container, 'connection').textContent).not.toContain('localhost');
	});
});

describe('Settings on a first run', () => {
	it('opens on Setup, and Finish setup saves the sidebar as it is and closes', async () => {
		const mac = fakeMac(listing(true));
		settingsStore.firstRun = true;
		settingsStore.openSettings();
		const { getByRole } = render(SettingsPage);
		expect(getByRole('tab', { name: /Setup/ }).getAttribute('aria-selected')).toBe('true');

		const finish = getByRole('button', { name: 'Finish setup' });
		await waitFor(() => expect(finish).not.toBeDisabled());
		await fireEvent.click(finish);
		await waitFor(() => expect(settingsStore.open).toBe(false));
		expect(mac.saves).toEqual([{ op: 'keep' }]);
		expect(settingsStore.firstRun).toBe(false);
	});

	it('Set up later closes and saves nothing, so the checklist comes back', async () => {
		const mac = fakeMac(listing(true));
		settingsStore.firstRun = true;
		settingsStore.openSettings();
		const { getByRole } = render(SettingsPage);
		await fireEvent.click(getByRole('button', { name: 'Set up later' }));
		expect(settingsStore.open).toBe(false);
		expect(mac.saves).toEqual([]);
		expect(settingsStore.firstRun).toBe(true);
	});

	it('sends the player to Sidebar, and keeps the checklist once a change there has ended the first run', async () => {
		fakeMac(listing(true));
		settingsStore.firstRun = true;
		settingsStore.openSettings();
		const { getByRole, queryByRole } = render(SettingsPage);
		await fireEvent.click(getByRole('button', { name: 'Open Sidebar' }));
		expect(settingsStore.section).toBe('sidebar');

		// Once the Mac's listing is in, which says first run too.
		await waitFor(() => expect(getByRole('button', { name: 'Finish setup' })).not.toBeDisabled());
		settingsStore.firstRun = false;
		await waitFor(() => expect(queryByRole('button', { name: 'Set up later' })).toBeNull());
		expect(getByRole('heading', { level: 1, name: 'Welcome to Vamp' })).toBeTruthy();
		expect(getByRole('tab', { name: /Setup/ }).textContent).toContain('1/2');
	});

	it('is still the same visit after stepping aside for a pick in the browser, and over once closed', () => {
		fakeMac();
		settingsStore.openSettings();
		settingsStore.startChecklist();
		settingsStore.stepAside();
		settingsStore.comeBack('sidebar');
		const { getByRole } = render(SettingsPage);
		expect(getByRole('tab', { name: /Setup/ })).toBeTruthy();
		expect(getByRole('tab', { name: /Sidebar/ }).getAttribute('aria-selected')).toBe('true');
		settingsStore.stepAside();
		settingsStore.openSettings();
		expect(settingsStore.checklist).toBe(false);
	});
});
