import { describe, expect, it } from 'vitest';
import { EFFECT_ROWS, LEAD, ROW_UNITS } from '$lib/components/v6/device-panel/effectRowsLayout';
import { controlFor } from '$lib/components/v6/device-panel/deviceControls';

describe('effect rows (ADR-563)', () => {
	const units = (r: number) => EFFECT_ROWS.filter((p) => p.row === r && p.col <= ROW_UNITS).reduce((n, p) => n + p.span, 0);

	it('fills the top row with the lead pair and never overruns a row', () => {
		expect(units(1) + LEAD.audio.length).toBe(ROW_UNITS);
		expect(units(2)).toBeLessThanOrEqual(ROW_UNITS);
	});

	it('stands Utility in its own column, both rows tall', () => {
		const utility = EFFECT_ROWS.find((p) => p.type === 'utility');
		expect(utility).toMatchObject({ col: ROW_UNITS + 1, rows: 2 });
	});

	it('places no two effects on one cell', () => {
		const taken = new Set<string>();
		const places = [...LEAD.midi.map((type, i) => ({ type, row: 1, col: 1 + i, span: 1, rows: 1 })), ...EFFECT_ROWS];
		for (const p of places)
			for (let r = p.row; r < p.row + (p.rows ?? 1); r++)
				for (let c = p.col; c < p.col + p.span; c++) {
					expect(taken.has(`${r}:${c}`)).toBe(false);
					taken.add(`${r}:${c}`);
				}
	});

	it('draws a control for every effect it places', () => {
		for (const type of [...LEAD.audio, ...LEAD.midi, ...EFFECT_ROWS.map((p) => p.type)]) expect(controlFor(type), type).toBeTruthy();
	});
});
