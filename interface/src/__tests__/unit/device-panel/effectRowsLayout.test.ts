import { describe, expect, it } from 'vitest';
import { ampFace, ampPlace, EFFECT_ROWS, LEAD, ROW_UNITS } from '$lib/components/v6/device-panel/effectRowsLayout';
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

	it('leads an audio track with Pedal, and has Saturator then Roar then Drum on every track', () => {
		expect(LEAD.audio.map((p) => [p.type, p.col])).toEqual([['pedal', 1], ['guitar', 2]]);
		expect(EFFECT_ROWS.filter((p) => p.row === 1).slice(-3).map((p) => p.type)).toEqual(['saturator', 'roar', 'drum']);
	});

	it('names and colours a loaded Guitar/Bass for the amp that is on', () => {
		expect(ampFace(0)).toEqual({ label: 'Guitar', ink: '#ffa529' });
		expect(ampFace(127)).toEqual({ label: 'Bass', ink: '#886ce4' });
	});

	it("gives the audio track's amp place to the Bass Amp where the chain has only that", () => {
		const place = LEAD.audio[1];
		const holding = (...types: string[]) => ampPlace(place, (t) => types.includes(t));
		expect(holding()).toBe(place);
		expect(holding('guitar', 'bass')).toBe(place);
		expect(holding('bass')).toMatchObject({ type: 'bass', label: 'Bass', col: place.col, span: 1 });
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
