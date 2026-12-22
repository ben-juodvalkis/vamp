import { describe, expect, it, vi, beforeEach } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

vi.mock('$lib/utils/logger', () => ({
	logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

import { listQuickSounds, parseSound, readQuickSounds, starQuickSound } from '$lib/server/quickSounds';
import type { QuickSound } from '$lib/types/quickSounds';

const sound = (name: string, fullPath = `/lib/Bass/${name}.adg`): QuickSound => ({
	name,
	path: `Bass/${name}.adg`,
	fullPath,
	type: '.adg',
	role: 'bass',
	source: 'place:Bass',
	placePath: '/lib/Bass'
});

let file: string;
beforeEach(() => {
	file = join(mkdtempSync(join(tmpdir(), 'quick-sounds-')), 'logs', 'quick-sounds.json');
});

describe('starred sounds on the Mac', () => {
	it('keeps the order they were starred in, per Place', () => {
		starQuickSound(file, 'place:bass', sound('Sub'), true);
		starQuickSound(file, 'place:bass', sound('Upright'), true);
		starQuickSound(file, 'place:drum', sound('Kit'), true);
		expect(readQuickSounds(file)).toEqual({
			'place:bass': [sound('Sub'), sound('Upright')],
			'place:drum': [sound('Kit')]
		});
	});

	it('starring a starred sound again leaves its place; unstarring one leaves the rest', () => {
		for (const n of ['Sub', 'Upright', 'Sub']) starQuickSound(file, 'place:bass', sound(n), true);
		expect(readQuickSounds(file)['place:bass'].map((s) => s.name)).toEqual(['Sub', 'Upright']);
		starQuickSound(file, 'place:bass', sound('Sub'), false);
		expect(readQuickSounds(file)['place:bass'].map((s) => s.name)).toEqual(['Upright']);
	});

	it('leaves out a sound whose file is gone and keeps it on disk', () => {
		const operator = sound('Operator', 'native:Operator');
		starQuickSound(file, 'place:bass', sound('Sub'), true);
		starQuickSound(file, 'place:bass', sound('Upright'), true);
		starQuickSound(file, 'place:bass', operator, true);
		const listed = listQuickSounds(file, (p) => p.includes('Upright'));
		expect(listed['place:bass'].map((s) => s.name)).toEqual(['Upright', 'Operator']);
		expect(readFileSync(file, 'utf8')).toContain('Sub.adg');
	});

	it('reads a missing or broken file as nothing starred', () => {
		expect(readQuickSounds(file)).toEqual({});
		starQuickSound(file, 'place:bass', sound('Sub'), true);
		writeFileSync(file, '{"places": {"place:bass": [');
		expect(readQuickSounds(file)).toEqual({});
	});
});

describe('parseSound', () => {
	it('keeps only what a load needs', () => {
		expect(parseSound({ ...sound('Sub'), peaks: 'x'.repeat(500), tags: ['Dark'] })).toEqual(sound('Sub'));
	});
	it('refuses anything without a name and a file', () => {
		for (const bad of [null, 'Sub', {}, { ...sound('Sub'), fullPath: 3 }, { ...sound('Sub'), name: '' }]) {
			expect(parseSound(bad)).toBeNull();
		}
	});
});
