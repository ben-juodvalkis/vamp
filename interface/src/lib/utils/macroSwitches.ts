/**
 * The macros of a rack that are switches (ADR-590): the surface's
 * `macro_switches` row, each macro's number to Live's labels for its low and
 * high end.
 */
export type MacroSwitches = ReadonlyMap<number, readonly [string, string]>;

export const MACRO_SWITCHES = 'macro_switches';
const TOP = 127;
const NONE: MacroSwitches = new Map();

/** The row as it arrives; no switches before it answers. */
export function parseMacroSwitches(raw: unknown): MacroSwitches {
	if (typeof raw !== 'string') return NONE;
	try {
		const row = JSON.parse(raw) as Record<string, unknown>;
		const found = new Map<number, readonly [string, string]>();
		for (const [macro, labels] of Object.entries(row ?? {})) {
			if (Array.isArray(labels) && labels.length === 2) found.set(Number(macro), [String(labels[0]), String(labels[1])]);
		}
		return found;
	} catch {
		return NONE;
	}
}

/**
 * How a switch stands at `value` (0..127): Live's word for it, whether it is
 * lit, and the value a tap writes. Live steps a button between 63 and 63.5.
 * A mapping turned round says "On" at the low end, and is lit there.
 */
export function macroSwitchState(labels: readonly [string, string], value: number): { label: string; on: boolean; next: number } {
	const high = value > TOP / 2 - 0.25;
	return { label: labels[high ? 1 : 0], on: labels[0] === 'On' ? !high : high, next: high ? 0 : TOP };
}
