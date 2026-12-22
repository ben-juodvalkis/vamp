import { describe, expect, it, vi, beforeEach } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

vi.mock('$lib/utils/logger', () => ({
	logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

import { listSidebar, parsePatch, readSidebar, setButtonInput, setDefaultPatch } from '$lib/server/sidebarSettings';
import type { DefaultPatch } from '$lib/types/sidebar';

const patch = (name: string, fullPath = `/lib/Bass/${name}.adg`): DefaultPatch => ({
	name,
	path: `Warm/${name}.adg`,
	fullPath,
	type: '.adg',
	role: 'bass',
	source: 'place:Bass',
	placePath: '/lib/Bass',
	folder: ['Warm']
});

let file: string;
beforeEach(() => {
	file = join(mkdtempSync(join(tmpdir(), 'sidebar-')), 'logs', 'sidebar.json');
});

describe('the sidebar settings on the Mac', () => {
	it('sets, replaces and clears one button without touching the rest', () => {
		setDefaultPatch(file, 'place:bass', patch('Sub'));
		setDefaultPatch(file, 'place:drum', patch('Kit'));
		setButtonInput(file, 'guitar', '3/4');
		setDefaultPatch(file, 'place:bass', patch('Upright'));
		expect(readSidebar(file)).toEqual({
			defaults: { 'place:drum': patch('Kit'), 'place:bass': patch('Upright') },
			inputs: { guitar: '3/4' }
		});
		setDefaultPatch(file, 'place:drum', null);
		setButtonInput(file, 'guitar', null);
		expect(readSidebar(file)).toEqual({ defaults: { 'place:bass': patch('Upright') }, inputs: {} });
	});

	it('leaves out a patch whose file is gone and keeps it on disk', () => {
		setDefaultPatch(file, 'place:bass', patch('Sub'));
		setDefaultPatch(file, 'place:key', patch('Operator', 'native:Operator'));
		expect(Object.keys(listSidebar(file, () => false).defaults)).toEqual(['place:key']);
		expect(readFileSync(file, 'utf8')).toContain('Sub.adg');
	});

	it('reads a missing, broken or foreign file as nothing set', () => {
		const nothing = { defaults: {}, inputs: {} };
		expect(readSidebar(file)).toEqual(nothing);
		setDefaultPatch(file, 'place:bass', patch('Sub'));
		for (const text of ['{"defaults": {', 'null', '{"defaults": {"place:bass": 3}, "inputs": {"kazoo": "1", "mic": 4}}']) {
			writeFileSync(file, text);
			expect(readSidebar(file)).toEqual(nothing);
		}
	});
});

describe('parsePatch', () => {
	it('keeps only what a load needs', () => {
		expect(parsePatch({ ...patch('Sub'), peaks: 'x'.repeat(500), tags: ['Dark'] })).toEqual(patch('Sub'));
		expect(parsePatch({ ...patch('Sub'), folder: undefined })?.folder).toEqual([]);
	});
	it('refuses anything without a name and a file', () => {
		for (const bad of [null, 'Sub', {}, { ...patch('Sub'), fullPath: 3 }, { ...patch('Sub'), name: '' }]) {
			expect(parsePatch(bad)).toBeNull();
		}
	});
});
