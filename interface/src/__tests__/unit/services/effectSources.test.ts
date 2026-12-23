/**
 * Vamp's own effects load from the user's effects folder, by name or alias
 * (ADR-498); native devices and utilities need no folder.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';

vi.mock('$lib/utils/logger', () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import { effectSource, effectAvailable, effectsFolderName, vampDevicesAvailable, _setEffectsFolderForTests, _setVampDevicesPlaceForTests } from '$lib/services/effectSources.svelte';
import { DEVICE_PRESETS } from '$lib/config/devicePresets';

afterEach(() => {
	_setEffectsFolderForTests(null);
	_setVampDevicesPlaceForTests(null);
});

describe('effect sources', () => {
	it('finds an effect by its name in the effects folder', () => {
		_setEffectsFolderForTests({ name: 'Shelf', source: 'place:Shelf', devices: { Guitar: 'Guitar/Guitar.adg' } });
		expect(effectSource(DEVICE_PRESETS.guitar)).toEqual({ source: 'place:Shelf', rel: 'Guitar/Guitar.adg', presetPath: '' });
		expect(effectsFolderName()).toBe('Shelf');
	});

	it('loads the Guitar/Bass rack, and a Guitar rack only where there is no merged one', () => {
		_setEffectsFolderForTests({ name: 'Shelf', source: 'place:Shelf', devices: { Guitar: 'Guitar/Guitar.adg', GuitarBass: 'Guitar/GuitarBass.adg' } });
		expect(effectSource(DEVICE_PRESETS.guitar)?.rel).toBe('Guitar/GuitarBass.adg');
	});

	it('names the file by its full path, which Live finds even when the Place was renamed in Live', () => {
		_setEffectsFolderForTests({ name: '+Effect', source: 'place:+Effect', path: '/Lib/Sidebar/Audio-Midi Effects/', devices: { Guitar: 'Guitar/Guitar.adg' } });
		expect(effectSource(DEVICE_PRESETS.guitar)?.presetPath).toBe('/Lib/Sidebar/Audio-Midi Effects/Guitar/Guitar.adg');
	});

	it('finds one by an alias: the shelf calls the Tone Shaper "Tone Shaper", the Octave "Pitch Shift"', () => {
		_setEffectsFolderForTests({ name: 'Shelf', source: 'place:Shelf', devices: { 'Tone Shaper': 'Tone/Tone Shaper.amxd', 'Pitch Shift': 'Utility/Pitch Shift.amxd' } });
		expect(effectSource(DEVICE_PRESETS.toneShaper)?.rel).toBe('Tone/Tone Shaper.amxd');
		expect(effectSource(DEVICE_PRESETS.octave)?.rel).toBe('Utility/Pitch Shift.amxd');
	});

	it('has none in Live\'s Audio Effects, so an effect is unavailable and a native device or utility is not', () => {
		_setEffectsFolderForTests({ name: 'Audio Effects', source: undefined, devices: undefined });
		expect(effectSource(DEVICE_PRESETS.guitar)).toBeNull();
		expect(effectAvailable('guitar')).toBe(false);
		expect(effectAvailable('reverb')).toBe(true);
		expect(effectAvailable('sequencer')).toBe(true);
		expect(effectsFolderName()).toBe('');
	});

	it('offers the utilities only while Vamp Devices is a Place, and counts it there until the listing says', () => {
		_setVampDevicesPlaceForTests(null);
		expect(vampDevicesAvailable()).toBe(true);
		expect(effectAvailable('sequencer')).toBe(true);
		_setVampDevicesPlaceForTests(false);
		expect(vampDevicesAvailable()).toBe(false);
		expect(effectAvailable('sequencer')).toBe(false);
		_setVampDevicesPlaceForTests(true);
		expect(effectAvailable('sequencer')).toBe(true);
	});
});
