/**
 * What picks a rack's chains, read from its preset file (ADR-589). Live's
 * Python API names a rack's chains but gives neither their chain-selector
 * zones nor the macro mapped to the selector; the preset file has both. The
 * file is found by the rack's name, as its variations' names are (ADR-531).
 */
import { statSync } from 'node:fs';
import type { RackChooserFile, RackFileChain } from '$lib/utils/rackChooser';
import { rackFileXml, searchRackFiles, unescapeXml } from './rackVariations';

/** Live writes a macro mapping as a controller on channel 16, numbered from 0. */
const MACRO_CHANNEL = 16;
const TAG = /<(\/?)([\w.]+)((?:\s+[\w.:]+="[^"]*")*)\s*(\/?)>/g;
const DEVICE_PRESETS = /<(\/?)DevicePresets\b[^>]*?(\/?)>/g;
const RACK_DEVICE = /^(Audio|Midi)EffectGroupDevice$|^InstrumentGroupDevice$/;

/** Where the `<DevicePresets>` whose content starts at `from` ends: a chain's devices, nested racks and all, are most of a file. */
function pastDevices(xml: string, from: number): number {
	DEVICE_PRESETS.lastIndex = from;
	for (let depth = 1, m; (m = DEVICE_PRESETS.exec(xml)); ) {
		if (m[1]) depth--;
		else if (!m[2]) depth++;
		if (depth === 0) return DEVICE_PRESETS.lastIndex;
	}
	return xml.length;
}

type Breakpoint = { x: number; y: number; bend: number };

function breakpoint(attrs: string): Breakpoint {
	const at = (key: string) => Number(new RegExp(`\\s${key}="([^"]*)"`).exec(attrs)?.[1] ?? 0);
	return { x: at('X'), y: at('Y'), bend: at('Bend') };
}

/**
 * What the selector reads at the macro's two ends. Live 12 saves the two
 * values; Live 13 a curve between them. Null for a curve that is not one
 * straight line over the macro's whole travel: its buttons would miss.
 */
function macroRange(selector: Map<string, string>, curve: Breakpoint[]): { min: number; max: number } | null {
	const num = (key: string, fallback: number) => Number(selector.get(key) ?? fallback);
	if (!selector.has('MappingCurve.OutMin')) return { min: num('MidiControllerRange.Min', 0), max: num('MidiControllerRange.Max', 127) };
	const [a, b] = curve.length ? curve : [{ x: 0, y: 0, bend: 0 }, { x: 1, y: 1, bend: 0 }];
	if (curve.length > 2 || !b || a.x !== 0 || b.x !== 1 || a.bend !== 0) return null;
	if (num('MappingCurve.InMin', 0) !== 0 || num('MappingCurve.InMax', 127) !== 127) return null;
	const lo = num('MappingCurve.OutMin', 0);
	const span = num('MappingCurve.OutMax', 127) - lo;
	return { min: lo + a.y * span, max: lo + b.y * span };
}

/**
 * The outer rack's chain selector and zones; a rack nested on one of its
 * chains has its own and is not read. Null for a file that is not a rack.
 */
export function rackChooserOf(xml: string): RackChooserFile | null {
	const stack: string[] = [];
	const selector = new Map<string, string>();
	const macroNames = new Map<number, string>();
	const chains: RackFileChain[] = [];
	const curve: Breakpoint[] = [];
	let isRack = false;

	TAG.lastIndex = 0;
	for (let m; (m = TAG.exec(xml)); ) {
		const [, closing, name, attrs, selfClosing] = m;
		if (closing) {
			stack.pop();
			continue;
		}
		if (stack.length >= 2 && stack[1] === 'GroupDevicePreset') {
			const value = () => unescapeXml(/\sValue="([^"]*)"/.exec(attrs)?.[1] ?? '');
			if (stack[2] === 'Device') {
				if (stack.length === 3 && RACK_DEVICE.test(name)) isRack = true;
				else if (stack.length === 4 && name.startsWith('MacroDisplayNames.')) macroNames.set(Number(name.slice(18)) + 1, value());
				else if (stack[4] === 'ChainSelector') {
					// Live 13 wraps the selector's parameter in a <Timeable>; Live 12 does not.
					const at = stack.slice(stack[5] === 'Timeable' ? 6 : 5);
					if (at.length === 1) selector.set(`${at[0]}.${name}`, value());
					else if (name === 'MappingCurveBreakpoint') curve.push(breakpoint(attrs));
				}
			} else if (stack[2] === 'BranchPresets') {
				if (stack.length === 4 && name === 'DevicePresets') {
					if (!selfClosing) TAG.lastIndex = pastDevices(xml, TAG.lastIndex);
					continue;
				}
				if (stack.length === 3) chains.push({ name: '', min: 0, max: 0, fadeMin: 0, fadeMax: 0 });
				const chain = chains[chains.length - 1];
				if (stack.length === 4 && name === 'Name') chain.name = value();
				else if (stack.length === 5 && stack[4] === 'BranchSelectorRange') {
					if (name === 'Min') chain.min = Number(value());
					else if (name === 'Max') chain.max = Number(value());
					else if (name === 'CrossfadeMin') chain.fadeMin = Number(value());
					else if (name === 'CrossfadeMax') chain.fadeMax = Number(value());
				}
			}
		}
		if (!selfClosing) stack.push(name);
	}
	if (!isRack) return null;

	const mapped = selector.get('KeyMidi.IsNote') === 'false' && Number(selector.get('KeyMidi.Channel')) === MACRO_CHANNEL;
	const macro = mapped ? Number(selector.get('KeyMidi.NoteOrController')) + 1 : null;
	const range = macro === null ? { min: 0, max: 127 } : macroRange(selector, curve);
	if (!range) return null;
	return { macro, macroName: macro === null ? null : (macroNames.get(macro) ?? null), ...range, chains };
}

const cache = new Map<string, RackChooserFile | null>();

/**
 * One entry per preset file named after the rack: two libraries may each have
 * a "Koto", and the client knows which one Live has loaded.
 */
export function rackChooserFiles(rackName: string, dbDir?: string): RackChooserFile[] {
	const found: RackChooserFile[] = [];
	searchRackFiles<never>(
		rackName,
		(path) => {
			const key = `${path}|${statSync(path).mtimeMs}`;
			let file = cache.get(key);
			if (file === undefined) {
				file = rackChooserOf(rackFileXml(path));
				if (cache.size > 128) cache.clear();
				cache.set(key, file);
			}
			if (file) found.push(file);
			return null;
		},
		dbDir
	);
	return found;
}
