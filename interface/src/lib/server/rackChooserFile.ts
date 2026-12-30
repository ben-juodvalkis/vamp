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

/**
 * The outer rack's chain selector and zones; a rack nested on one of its
 * chains has its own and is not read. Null for a file that is not a rack.
 */
export function rackChooserOf(xml: string): RackChooserFile | null {
	const stack: string[] = [];
	const selector = new Map<string, string>();
	const macroNames = new Map<number, string>();
	const chains: RackFileChain[] = [];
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
				else if (stack.length === 6 && stack[4] === 'ChainSelector') selector.set(`${stack[5]}.${name}`, value());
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
	return {
		macro,
		macroName: macro === null ? null : (macroNames.get(macro) ?? null),
		min: macro === null ? 0 : Number(selector.get('MidiControllerRange.Min') ?? 0),
		max: macro === null ? 127 : Number(selector.get('MidiControllerRange.Max') ?? 127),
		chains
	};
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
