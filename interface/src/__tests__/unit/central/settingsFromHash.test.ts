/**
 * `#settings[/<section>]` opens Settings (ADR-520): Vamp for Mac's
 * "Settings…" (⌘,) sets it on its window's page.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { browserModeStore } from '$lib/stores/v6/browserModeStore.svelte';
import { settingsStore, openSettingsFromHash } from '$lib/stores/v6/settingsStore.svelte';

describe('openSettingsFromHash', () => {
	beforeEach(() => {
		settingsStore.closeSettings();
		settingsStore.section = 'recording';
	});

	it('opens Settings where it was left on #settings', () => {
		settingsStore.section = 'grooves';
		expect(openSettingsFromHash('#settings')).toBe(true);
		expect(settingsStore.open).toBe(true);
		expect(settingsStore.section).toBe('grooves');
	});

	it('opens on the section named', () => {
		expect(openSettingsFromHash('#settings/connection')).toBe(true);
		expect(settingsStore.section).toBe('connection');
	});

	it('opens where it was left for a section that does not exist', () => {
		expect(openSettingsFromHash('#settings/nope')).toBe(true);
		expect(settingsStore.open).toBe(true);
		expect(settingsStore.section).toBe('recording');
	});

	it('reads a section name from before ADR-534 as the section that took it over', () => {
		settingsStore.section = 'grooves';
		expect(openSettingsFromHash('#settings/general')).toBe(true);
		expect(settingsStore.section).toBe('recording');
		expect(openSettingsFromHash('#settings/features')).toBe(true);
		expect(settingsStore.section).toBe('integrations');
	});

	it('opens the sidebar’s own setup where the address named the folders', () => {
		for (const hash of ['#settings/places', '#settings/library']) {
			browserModeStore.closeSidebarSetup();
			settingsStore.openSettings();
			expect(openSettingsFromHash(hash)).toBe(true);
			expect(settingsStore.open).toBe(false);
			expect(browserModeStore.sidebarSetup).toMatchObject({ at: null });
		}
	});

	it('leaves any other hash alone', () => {
		expect(openSettingsFromHash('')).toBe(false);
		expect(openSettingsFromHash('#other')).toBe(false);
		expect(openSettingsFromHash('#settingsx')).toBe(false);
		expect(settingsStore.open).toBe(false);
	});
});
