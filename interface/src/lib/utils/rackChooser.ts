/**
 * A rack's chooser (ADR-589): the control that picks which of its chains
 * plays, as a set of named choices. Pure; `services/rackChooser.svelte.ts`
 * feeds it.
 */
import { cleanParameterName, isEmptyMacroName } from './macroLayoutUtils';

/** A chain in a rack's file: its zone on the chain selector, and the part of it at full level. */
export interface RackFileChain {
	name: string;
	min: number;
	max: number;
	fadeMin: number;
	fadeMax: number;
}

/** What a rack's file says picks its chains. `macro` (1-based) is null when no macro is mapped to the selector. */
export interface RackChooserFile {
	macro: number | null;
	macroName: string | null;
	/** The selector values the macro's 0 and 127 stand for. */
	min: number;
	max: number;
	chains: RackFileChain[];
}

export interface RackChoice {
	label: string;
	/** What to write to pick it. */
	value: number;
	/** Its zone on the chain selector, both ends in it. */
	lo: number;
	hi: number;
}

export interface RackChooser {
	/** The parameter it writes: a macro, or the chain selector itself. */
	paramIndex: number;
	/** Whether that is a macro, which the choices then replace. */
	isMacro: boolean;
	title: string;
	min: number;
	max: number;
	choices: RackChoice[];
}

export const CHAIN_SELECTOR = 'Chain Selector';
const TOP = 127;
/** Past this many the control stays a knob: the buttons would be too small to read. */
export const MAX_CHOICES = 24;

/**
 * Whether the file's name for its macro is the one Live gives it. A macro
 * nobody renamed is "Macro N" in the file, while Live calls it that or, once
 * mapped (13.0b32), by its target: the chain selector.
 */
function sameMacro(fileName: string | null, liveName: string): boolean {
	if (isEmptyMacroName(fileName)) return isEmptyMacroName(liveName) || cleanParameterName(liveName) === CHAIN_SELECTOR;
	return cleanParameterName(liveName) === cleanParameterName(fileName ?? '');
}

/** Turn zones into choices, or null when the selector blends chains or has nothing to choose. */
function choicesOf(file: RackChooserFile, liveNames: string[] | null): RackChoice[] | null {
	const zones = new Map<string, { labels: string[]; lo: number; hi: number; aim: number }>();
	file.chains.forEach((c, i) => {
		const key = `${c.min}-${c.max}`;
		const label = (liveNames?.[i] ?? c.name).trim() || String(i + 1);
		const zone = zones.get(key);
		if (zone) zone.labels.push(label);
		else zones.set(key, { labels: [label], lo: c.min, hi: c.max, aim: c.fadeMax >= c.fadeMin ? (c.fadeMin + c.fadeMax) / 2 : (c.min + c.max) / 2 });
	});
	// A chain that always sounds is a layer under the choices, not one of them.
	const picks = [...zones.values()].filter((z) => !(z.lo <= 0 && z.hi >= TOP)).sort((a, b) => a.lo - b.lo);
	if (picks.some((z, i) => i > 0 && z.lo <= picks[i - 1].hi)) return null;

	const span = file.max - file.min;
	if (span === 0) return null;
	const out: RackChoice[] = [];
	for (const z of picks) {
		// Whole macro steps, as Live's own knob takes; the nearest that lands in the zone.
		const exact = ((z.aim - file.min) / span) * TOP;
		const value = [Math.round(exact), Math.floor(exact), Math.ceil(exact)].find((v) => {
			const lands = file.min + (v / TOP) * span;
			return v >= 0 && v <= TOP && lands >= z.lo && lands < z.hi + 1;
		});
		if (value === undefined) continue; // out of the macro's reach
		out.push({ label: z.labels.join(' + '), value, lo: z.lo, hi: z.hi });
	}
	return out.length >= 2 && out.length <= MAX_CHOICES ? out : null;
}

/** Chains sharing the selector evenly, as Live spreads them ("Distribute Ranges Equally"). */
export function evenChains(names: string[]): RackFileChain[] {
	const step = (TOP + 1) / names.length;
	return names.map((name, i) => {
		const min = Math.ceil(i * step);
		const max = Math.ceil((i + 1) * step) - 1;
		return { name, min, max, fadeMin: min, fadeMax: max };
	});
}

/**
 * The rack's chooser, or null.
 *
 * `files` are the preset files of the rack's name. One is believed when the
 * macro it maps has the name Live gives that macro and it holds as many
 * chains as Live does (`liveNames`, null until Live has said). With none, a
 * macro whose name is in `knownNames` is taken to spread evenly over the
 * chains Live names.
 */
export function rackChooserFrom(
	files: RackChooserFile[],
	paramNames: string[],
	liveNames: string[] | null,
	knownNames: string[] = []
): RackChooser | null {
	const build = (file: RackChooserFile, paramIndex: number): RackChooser | null => {
		const choices = choicesOf(file, liveNames);
		if (!choices) return null;
		const name = file.macro === null ? '' : paramNames[paramIndex];
		return {
			paramIndex,
			isMacro: file.macro !== null,
			title: isEmptyMacroName(name) || name === CHAIN_SELECTOR ? 'Chains' : cleanParameterName(name),
			min: file.min,
			max: file.max,
			choices
		};
	};
	for (const file of files) {
		if (liveNames && liveNames.length !== file.chains.length) continue;
		const at = file.macro ?? paramNames.indexOf(CHAIN_SELECTOR);
		if (at < 1 || !paramNames[at]) continue;
		if (file.macro !== null && !sameMacro(file.macroName, paramNames[at])) continue;
		return build(file, at);
	}
	if (!liveNames || liveNames.length < 2) return null;
	const known = new Set(knownNames.map((n) => n.toLowerCase()));
	const macro = paramNames.findIndex((n, i) => i >= 1 && i <= 16 && !!n && known.has(cleanParameterName(n).toLowerCase()));
	if (macro < 1) return null;
	return build({ macro, macroName: paramNames[macro], min: 0, max: TOP, chains: evenChains(liveNames) }, macro);
}

/** Which choice the control's value sits on, -1 in a gap between zones. */
export function choiceAt(chooser: RackChooser, value: number | undefined): number {
	if (typeof value !== 'number') return -1;
	const at = chooser.min + (value / TOP) * (chooser.max - chooser.min);
	return chooser.choices.findIndex((c) => at >= c.lo && at < c.hi + 1);
}

/** The surface's `chain_names` row, null before it answers. */
export function parseChainNames(raw: unknown): string[] | null {
	if (typeof raw !== 'string') return null;
	try {
		const v = JSON.parse(raw) as unknown;
		return Array.isArray(v) ? v.map(String) : null;
	} catch {
		return null;
	}
}
