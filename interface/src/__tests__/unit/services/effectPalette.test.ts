import { describe, expect, it } from 'vitest';
import { afterEach, beforeEach } from 'vitest';
import { chipFamily, fitBlocks, PALETTE_ROWS, paletteBlocks, paletteColumns, paletteLabel, paletteTail } from '$lib/services/effectPalette';
import { _setEffectsFolderForTests } from '$lib/services/effectSources.svelte';

const names = (row: ({ name: string } | null)[]) => row.map((e) => e?.name ?? null);

describe('effectPalette', () => {
	it('is one layout on every MIDI track', () => {
		expect(paletteBlocks('kit')).toEqual(paletteBlocks('instrument'));
		expect(paletteBlocks('kit').map((b) => b.family)).toEqual(['midi', 'tone', 'dynamics', 'distortion', 'guitar', 'modulation', 'echo', 'reverb']);
	});

	it('drops only the MIDI block on an audio track, the rest in the same order', () => {
		expect(paletteBlocks('audio').map((b) => b.family)).toEqual(['tone', 'dynamics', 'distortion', 'guitar', 'modulation', 'echo', 'reverb']);
		expect(paletteBlocks('audio')).toEqual(paletteBlocks('kit').slice(1));
	});

	it('keeps a slot for an effect not on this Mac', () => {
		// Live's own Random over Arpeggiator: both load by name, no file needed.
		const midi = paletteBlocks('kit')[0];
		expect(midi.rows.map(names)).toEqual([['Random'], ['Arpeggiator'], [null], ['Chord']]);
		expect(midi.rows[0][0]).toMatchObject({ kind: 'midi-effect', preset: 'random', fullPath: 'default:random' });
		const echo = paletteBlocks('kit').find((b) => b.family === 'echo')!;
		// Comb and Pitch Hack are files in the effects folder, absent here.
		expect(echo.rows.map((r) => r[0] && paletteLabel(r[0]))).toEqual(['Echo', null, 'Stutter', null]);
	});

	it('is eight columns, four rows deep but three for the amps, the closed bar its first row', () => {
		const all = paletteBlocks('kit');
		expect(all.reduce((n, b) => n + b.cols, 0)).toBe(8);
		expect(all.every((b) => b.cols === 1)).toBe(true);
		for (const b of all) expect(b.rows.length, b.family).toBe(b.family === 'guitar' ? 3 : PALETTE_ROWS);
		expect(fitBlocks(all, 8)).toHaveLength(all.length);
		expect(fitBlocks(all, 7)).toHaveLength(all.length - 1);
	});

	it('loads as the defaults did, with short labels', () => {
		expect(paletteBlocks('kit')[0].rows[1][0]).toMatchObject({ kind: 'midi-effect', preset: 'arpeggiator', fullPath: 'default:arpeggiator' });
		expect(paletteLabel({ name: 'Glue Compressor', preset: 'squash' })).toBe('Glue');
		expect(paletteLabel({ name: 'Blur', preset: 'smudge' })).toBe('Blur');
		expect(paletteLabel({ name: 'Multiband Dynamics', preset: 'ott' })).toBe('Multi\u00adband');
		expect(paletteLabel({ name: 'MidiWheels' })).toBe('Wheels');
	});

	it('fits as many tile columns as the width holds', () => {
		expect(paletteColumns(166, 80, 6)).toBe(2);
		expect(paletteColumns(0, 80, 6)).toBe(0);
	});

	describe('files in the effects folder (ADR-548)', () => {
		beforeEach(() =>
			_setEffectsFolderForTests({
				name: '+Effect',
				source: 'place:+Effect',
				path: '/fx',
				devices: { MidiWheels: 'Midi Effect/MidiWheels.amxd' }
			})
		);
		afterEach(() => _setEffectsFolderForTests(null));

		it('loads the wheels as their file', () => {
			expect(paletteBlocks('kit')[0].rows[2][0]).toEqual({ name: 'MidiWheels', fullPath: '/fx/Midi Effect/MidiWheels.amxd', source: 'place:+Effect', rel: 'Midi Effect/MidiWheels.amxd', kind: 'midi-effect' });
		});
	});

	it('loads Live\'s own Shifter, by name, under the chevron', () => {
		const shifter = paletteTail()[1];
		expect(shifter.family).toBe('distortion');
		expect(shifter.fx).toMatchObject({ name: 'Shifter', preset: 'shifter', fullPath: 'default:shifter' });
		expect(paletteLabel(shifter.fx!)).toBe('Shifter');
	});

	it('puts Utility and Shifter in the chevron\'s column, Limiter with Glue, Blur with modulation, Pedal with the guitar', () => {
		expect(paletteTail().map((t) => t.family)).toEqual(['utility', 'distortion']);
		expect(paletteTail().map((t) => paletteLabel(t.fx!))).toEqual(['Utility', 'Shifter']);
		const dyn = paletteBlocks('kit').find((b) => b.family === 'dynamics')!;
		expect(dyn.rows.map((r) => r[0] && paletteLabel(r[0]))).toEqual(['Glue', 'Multi\u00adband', 'Gate', 'Limiter']);
		const mod = paletteBlocks('kit').find((b) => b.family === 'modulation')!;
		// Blur is a file in the effects folder, absent here: its slot stays.
		expect(mod.rows.map((r) => r[0] && paletteLabel(r[0]))).toEqual(['Trem', 'Chorus', 'Phaser', null]);
		const guitar = paletteBlocks('kit').find((b) => b.family === 'guitar')!;
		expect(paletteLabel(guitar.rows[1][0]!)).toBe('Pedal');
		expect(paletteLabel({ name: 'Saturator', preset: 'saturator' })).toBe('Saturator');
	});

	it('colours a chip by its own family, not its column\'s', () => {
		const echo = paletteBlocks('kit').find((b) => b.family === 'echo')!;
		expect(echo.rows.map((r) => r[0] && chipFamily(r[0]))).toEqual(['time', null, 'glitch', null]);
		expect(chipFamily({ name: 'MidiWheels' })).toBe('midi');
	});
});
