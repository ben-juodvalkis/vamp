import { describe, expect, it } from 'vitest';
import { choiceAt, evenChains, parseChainNames, rackChooserFrom, type RackChooserFile } from '$lib/utils/rackChooser';

const chain = (name: string, min: number, max: number) => ({ name, min, max, fadeMin: min, fadeMax: max });
const NAMES = ['Device On', 'Articulation', 'Attack', 'Macro 3', 'Chain Selector'];
const file = (over: Partial<RackChooserFile> = {}): RackChooserFile => ({
	macro: 1, macroName: 'Articulation', min: 0, max: 127,
	chains: [chain('Long', 0, 42), chain('Short', 43, 85), chain('Flutter', 86, 127)],
	...over
});

describe('rackChooserFrom (ADR-589)', () => {
	it('makes one choice per chain, each written to the middle of its zone', () => {
		const c = rackChooserFrom([file()], NAMES, null)!;
		expect(c).toMatchObject({ paramIndex: 1, isMacro: true, title: 'Articulation' });
		expect(c.choices.map((x) => x.label)).toEqual(['Long', 'Short', 'Flutter']);
		c.choices.forEach((x, i) => expect(choiceAt(c, x.value)).toBe(i));
	});
	it('needs no particular macro name when a file says what the macro does', () => {
		const c = rackChooserFrom([file({ macro: 2, macroName: 'Attack' })], NAMES, null)!;
		expect([c.paramIndex, c.title]).toEqual([2, 'Attack']);
	});
	it('writes through the range the macro is mapped to, reversed too', () => {
		const chains = [chain('A', 0, 0), chain('B', 1, 1), chain('C', 2, 2)];
		const up = rackChooserFrom([file({ min: 0, max: 2, chains })], NAMES, null)!;
		expect(up.choices.map((x) => x.value)).toEqual([0, 64, 127]);
		const down = rackChooserFrom([file({ min: 2, max: 0, chains })], NAMES, null)!;
		expect(choiceAt(down, 0)).toBe(2);
		expect(choiceAt(down, 127)).toBe(0);
	});
	it("takes Live's names for renamed chains, and drops a file with another number of chains", () => {
		expect(rackChooserFrom([file()], NAMES, ['Long', 'Tut', 'Flutter'])!.choices[1].label).toBe('Tut');
		expect(rackChooserFrom([file()], NAMES, ['Long', 'Short'])).toBeNull();
	});
	it('picks the file whose macro has the name Live gives it, among files of one name', () => {
		const other = file({ macro: 2, macroName: 'Tone', chains: [chain('X', 0, 63), chain('Y', 64, 127)] });
		expect(rackChooserFrom([other, file()], NAMES, null)!.choices).toHaveLength(3);
	});
	it("knows a macro nobody renamed, which Live 13 calls by its target", () => {
		const unnamed = [file({ macroName: 'Macro 1' })];
		expect(rackChooserFrom(unnamed, ['Device On', 'Chain Selector', 'Attack', 'Macro 3', 'Chain Selector'], null)).toMatchObject({ paramIndex: 1, title: 'Chains' });
		expect(rackChooserFrom(unnamed, ['Device On', 'Macro 1', 'Attack'], null)).toMatchObject({ paramIndex: 1, title: 'Chains' });
		expect(rackChooserFrom(unnamed, NAMES, null)).toBeNull();
	});
	it('writes the chain selector itself when no macro is mapped to it', () => {
		const c = rackChooserFrom([file({ macro: null, macroName: null })], NAMES, null)!;
		expect(c).toMatchObject({ paramIndex: 4, isMacro: false, title: 'Chains' });
	});
	it('offers nothing where chains blend, or all share one zone', () => {
		expect(rackChooserFrom([file({ chains: [chain('A', 0, 80), chain('B', 40, 127)] })], NAMES, null)).toBeNull();
		expect(rackChooserFrom([file({ macro: null, chains: [chain('A', 0, 0), chain('B', 0, 0)] })], NAMES, null)).toBeNull();
	});
	it('leaves out a chain that always sounds, and joins chains that share a zone', () => {
		const chains = [chain('Room', 0, 127), chain('A', 0, 63), chain('A sub', 0, 63), chain('B', 64, 127)];
		expect(rackChooserFrom([file({ chains })], NAMES, null)!.choices.map((x) => x.label)).toEqual(['A + A sub', 'B']);
	});
	it('without a file, spreads a known macro evenly over the chains Live names', () => {
		const c = rackChooserFrom([], NAMES, ['Long', 'Short', 'Flutter'], ['articulation'])!;
		expect(c.choices.map((x) => [x.lo, x.hi])).toEqual([[0, 42], [43, 85], [86, 127]]);
		expect(rackChooserFrom([], NAMES, ['Long', 'Short'], [])).toBeNull();
		expect(rackChooserFrom([], NAMES, null, ['Articulation'])).toBeNull();
	});
});

describe('evenChains', () => {
	it("matches the zones of the Koto's rack (seven articulations)", () => {
		expect(evenChains(Array(7).fill('')).map((c) => [c.min, c.max])).toEqual([[0, 18], [19, 36], [37, 54], [55, 73], [74, 91], [92, 109], [110, 127]]);
	});
});

describe('parseChainNames', () => {
	it('is null before the row answers', () => {
		expect(parseChainNames(undefined)).toBeNull();
		expect(parseChainNames('["A","B"]')).toEqual(['A', 'B']);
	});
});
