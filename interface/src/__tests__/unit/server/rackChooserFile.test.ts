import { describe, expect, it } from 'vitest';
import { rackChooserOf } from '$lib/server/rackChooserFile';

const v = (tag: string, value: string | number) => `<${tag} Value="${value}" />`;
const selector = (channel: number, macro: number, min = 0, max = 127) =>
	`<ChainSelector><KeyMidi>${v('IsNote', 'false')}${v('Channel', channel)}${v('NoteOrController', macro)}</KeyMidi>${v('Manual', 0)}<MidiControllerRange>${v('Min', min)}${v('Max', max)}</MidiControllerRange></ChainSelector>`;
const branch = (name: string, lo: number, hi: number, inner = '') =>
	`<InstrumentBranchPreset Id="0">${v('Name', name)}<DevicePresets>${inner}</DevicePresets><BranchSelectorRange>${v('Min', lo)}${v('Max', hi)}${v('CrossfadeMin', lo)}${v('CrossfadeMax', hi)}</BranchSelectorRange></InstrumentBranchPreset>`;
const rack = (sel: string, branches: string) =>
	`<GroupDevicePreset><Device><InstrumentGroupDevice Id="0">${v('MacroDisplayNames.0', 'Style &amp; Bow')}${v('MacroDisplayNames.1', 'Attack')}${sel}</InstrumentGroupDevice></Device><BranchPresets>${branches}</BranchPresets></GroupDevicePreset>`;
const doc = (inner: string) => `<?xml version="1.0" encoding="UTF-8"?>\n<Ableton MajorVersion="5">${inner}</Ableton>`;

describe('rackChooserOf (ADR-589)', () => {
	it("reads the mapped macro and each chain's zone, never a nested rack's", () => {
		const nested = rack(selector(16, 5), branch('Inner', 3, 4));
		const got = rackChooserOf(doc(rack(selector(16, 0, 10, 90), branch('Long &gt; 1', 0, 63, nested) + branch('Short', 64, 127))));
		expect(got).toEqual({
			macro: 1, macroName: 'Style & Bow', min: 10, max: 90,
			chains: [
				{ name: 'Long > 1', min: 0, max: 63, fadeMin: 0, fadeMax: 63 },
				{ name: 'Short', min: 64, max: 127, fadeMin: 64, fadeMax: 127 }
			]
		});
	});
	it('reads no macro from a selector mapped to a MIDI controller, or not at all', () => {
		expect(rackChooserOf(doc(rack(selector(0, 1), branch('A', 0, 0))))).toMatchObject({ macro: null, min: 0, max: 127 });
		expect(rackChooserOf(doc(rack('<ChainSelector />', branch('A', 0, 0))))).toMatchObject({ macro: null });
	});
	describe("Live 13's files: the mapping inside a Timeable, its range a curve", () => {
		const points = (...at: [number, number, number][]) => at.map(([x, y, b]) => `<MappingCurveBreakpoint X="${x}" Y="${y}" Bend="${b}" />`).join('');
		const selector13 = (min: number, max: number, breakpoints: string, inMin = 0) =>
			`<ChainSelector><Timeable>${v('LomId', 0)}<KeyMidi>${v('IsNote', 'false')}${v('Channel', 16)}${v('NoteOrController', 0)}</KeyMidi><MappingCurve><Breakpoints>${breakpoints}</Breakpoints>${v('OutMin', min)}${v('OutMax', max)}${v('ModulationOutMin', -1)}${v('ModulationOutMax', 1)}${v('InMin', inMin)}${v('InMax', 127)}</MappingCurve>${v('MacroMappingMode', 0)}${v('Manual', 0)}</Timeable>${v('RelativePosition', 0)}</ChainSelector>`;
		const of = (sel: string) => rackChooserOf(doc(rack(sel, branch('A', 0, 63) + branch('B', 64, 127))));
		it('reads a straight mapping', () => {
			expect(of(selector13(0, 5, points([0, 0, 0], [1, 1, 0])))).toMatchObject({ macro: 1, macroName: 'Style & Bow', min: 0, max: 5 });
		});
		it('reads a reversed one', () => {
			expect(of(selector13(0, 127, points([0, 1, 0], [1, 0, 0])))).toMatchObject({ macro: 1, min: 127, max: 0 });
		});
		it('leaves a bent, stepped or part-travel mapping to its knob', () => {
			expect(of(selector13(0, 127, points([0, 0, 0.4], [1, 1, 0])))).toBeNull();
			expect(of(selector13(0, 127, points([0, 0, 0], [0.5, 1, 0], [1, 1, 0])))).toBeNull();
			expect(of(selector13(0, 127, points([0, 0, 0], [1, 1, 0]), 20))).toBeNull();
		});
	});
	it('is null for a file that is not a rack', () => {
		expect(rackChooserOf(doc('<MultiSampler />'))).toBeNull();
	});
});
