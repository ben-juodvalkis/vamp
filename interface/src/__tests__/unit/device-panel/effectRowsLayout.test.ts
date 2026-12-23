import { describe, expect, it } from 'vitest';
import { EFFECT_ROWS, LEAD, ROW_UNITS } from '$lib/components/v6/device-panel/effectRowsLayout';
import { controlFor } from '$lib/components/v6/device-panel/deviceControls';

describe('effect rows (ADR-563)', () => {
	const units = (r: number) => EFFECT_ROWS.filter((p) => p.row === r).reduce((n, p) => n + p.span, 0);

	it('fills both rows exactly, the top one with the lead pair', () => {
		expect(units(1) + LEAD.audio.reduce((n, p) => n + p.span, 0)).toBe(ROW_UNITS);
		expect(units(1) + LEAD.midi.reduce((n, p) => n + p.span, 0)).toBe(ROW_UNITS);
		expect(units(2)).toBe(ROW_UNITS);
		for (const p of EFFECT_ROWS) expect(p.col + p.span - 1, p.type).toBeLessThanOrEqual(ROW_UNITS);
	});

	it('puts Utility at the bottom row\'s right end, one row tall', () => {
		expect(EFFECT_ROWS.find((p) => p.type === 'utility')).toMatchObject({ row: 2, col: ROW_UNITS, span: 1 });
	});

	it('places no two effects on one cell', () => {
		const taken = new Set<string>();
		const places = [...LEAD.midi, ...EFFECT_ROWS];
		for (const p of places)
			for (let r = p.row; r < p.row + 1; r++)
				for (let c = p.col; c < p.col + p.span; c++) {
					expect(taken.has(`${r}:${c}`)).toBe(false);
					taken.add(`${r}:${c}`);
				}
	});

	it('draws a control for every effect it places', () => {
		for (const type of [...LEAD.audio, ...LEAD.midi, ...EFFECT_ROWS].map((p) => p.type)) expect(controlFor(type), type).toBeTruthy();
	});
});

describe('a one-unit place draws an XY as its Y (ySlider)', () => {
	it('reads the Y and writes it with the X left where it is', async () => {
		const { ySlider } = await import('$lib/components/v6/device-panel/deviceControls');
		const chorus = controlFor('chorus')!;
		if (chorus.kind !== 'xy') throw new Error('chorus is an XY');
		const values: Record<number, number> = { 3: 0.3, 15: 0.6 };
		const get = (ref: number | { index: number }) => values[typeof ref === 'number' ? ref : ref.index];
		const slider = ySlider(chorus);
		expect(slider.kind).toBe('slider');
		expect(slider.read(get)).toBe(0.6);
		expect(slider.write(0.9, get)).toEqual(chorus.write(0.3, 0.9, get));
	});
});
