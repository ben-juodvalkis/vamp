import { describe, expect, it } from 'vitest';
import { applySidebarChange, isInside, newAudioButton, newFolderButton, patchFrom, sameFolder } from '$lib/utils/sidebarButtons';
import type { SidebarChange } from '$lib/types/sidebar';

const [a, b, c] = ['Drum', 'Bass', 'Keys'].map((name) => newFolderButton(name[0], { key: `place:/${name}`, name, role: name.toLowerCase() }));
const list = [a, b, c];
const order = (change: SidebarChange) => applySidebarChange(list, change).map((x) => x.id).join('');

describe('applySidebarChange', () => {
	it('moves a button before another, or to the end', () => {
		expect(order({ op: 'move', id: 'K', before: 'D' })).toBe('KDB');
		expect(order({ op: 'move', id: 'D', before: null })).toBe('BKD');
		expect(order({ op: 'move', id: 'D', before: 'K' })).toBe('BDK');
		expect(order({ op: 'move', id: 'D', before: 'D' })).toBe('DBK');
	});

	it('moves to the end when the button it was to stand before is gone', () => {
		expect(order({ op: 'move', id: 'D', before: 'gone' })).toBe('BKD');
	});

	it('adds at the end or before a button, once however often it is sent', () => {
		const mic = newAudioButton('M');
		expect(order({ op: 'add', button: mic })).toBe('DBKM');
		expect(order({ op: 'add', button: mic, before: 'B' })).toBe('DMBK');
		const added = applySidebarChange(list, { op: 'add', button: mic });
		expect(applySidebarChange(added, { op: 'add', button: mic })).toBe(added);
	});

	it('edits only what its kind of button has', () => {
		const edited = applySidebarChange([a, newAudioButton('M')], { op: 'edit', id: 'M', set: { name: 'Mic', input: '1', folder: ['x'] } })[1];
		expect(edited).toEqual({ ...newAudioButton('M'), name: 'Mic', input: '1' });
	});

	it("keeps the Mac's first patch until the player chooses", () => {
		const first = { ...a, starter: true as const };
		const after = (set: object) => applySidebarChange([first], { op: 'edit', id: 'D', set })[0];
		expect(after({ name: 'Kits' })).toMatchObject({ name: 'Kits', starter: true });
		expect(after({ patch: null })).not.toHaveProperty('starter');
	});

	it('answers the same list when the button is gone, or nothing was asked', () => {
		for (const change of [{ op: 'remove', id: 'x' }, { op: 'edit', id: 'x', set: { name: 'X' } }, { op: 'move', id: 'x', before: null }, { op: 'keep' }] as const) {
			expect(applySidebarChange(list, change)).toBe(list);
		}
	});
});

describe('isInside', () => {
	it('is the folder itself or anything under it', () => {
		expect(isInside(['Kits', '808'], ['Kits'])).toBe(true);
		expect(isInside(['Kits'], ['Kits'])).toBe(true);
		expect(isInside(['Kits'], [])).toBe(true);
		expect(isInside(['Kits'], ['Kits', '808'])).toBe(false);
	});
});

it('a patch is saved with what a load needs and the folder it was picked in, without its picture', () => {
	const tile = { name: 'Sub', path: 'Warm/Sub.adg', fullPath: '/lib/Bass/Warm/Sub.adg', type: '.adg', kind: 'instrument', peaks: 'xxxx' } as const;
	const saved = JSON.parse(JSON.stringify(patchFrom(tile, ['Warm'])));
	expect(saved).toEqual({ name: 'Sub', path: 'Warm/Sub.adg', fullPath: '/lib/Bass/Warm/Sub.adg', type: '.adg', kind: 'instrument', folder: ['Warm'] });
});

it('two folder paths are the same folder only at the same depth', () => {
	expect(sameFolder([], [])).toBe(true);
	expect(sameFolder(['Warm'], ['Warm'])).toBe(true);
	expect(sameFolder(['Warm', 'Deep'], ['Warm'])).toBe(false);
	expect(sameFolder(['Warm'], ['Hard'])).toBe(false);
});
