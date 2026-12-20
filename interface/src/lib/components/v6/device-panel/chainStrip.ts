/**
 * The chain strip over the effect rows (ADR-576): every device on the
 * chain, in Live's order, a chip each. A tap opens a device's view; a
 * drag along the strip moves it, as a drag in the chain overview does.
 */
import { chipFamily, paletteLabel } from '$lib/services/effectPalette';
import { clampChainIndex } from '$lib/utils/chainDrop';

interface Device {
	devicePath: string;
	className: string;
	name: string;
}

export interface StripChip<D extends Device> {
	/** Stable across Live's renumbering: class, name and which of those it is. */
	key: string;
	/** Class and name: what the reorder queue matches Live's report by. */
	sig: string;
	/** Where Live has it now. */
	path: string;
	device: D;
	/** Its `DEVICE_PRESETS` type, or null for an instrument, a rack, a plug-in or a Max device with none. */
	type: string | null;
	/** The chip's short name, numbered where several share it. */
	label: string;
	family: string | undefined;
	instrument: boolean;
}

/** `devices` in chain order; `instrumentPath` the one that stays put; `typeOf` is `effectTypeOf`. */
export function stripChips<D extends Device>(
	devices: readonly D[],
	instrumentPath: string | null,
	typeOf: (d: Device) => string | null
): StripChip<D>[] {
	const seen = new Map<string, number>();
	const out = devices.map((device) => {
		const sig = `${device.className}|${device.name}`;
		const nth = seen.get(sig) ?? 0;
		seen.set(sig, nth + 1);
		const instrument = device.devicePath === instrumentPath;
		const type = instrument ? null : typeOf(device);
		const named = { name: device.name, preset: type ?? undefined };
		return {
			key: `${sig}|${nth}`,
			sig,
			path: device.devicePath,
			device,
			type,
			label: instrument ? device.name : paletteLabel(named),
			family: instrument ? undefined : chipFamily(named),
			instrument
		};
	});
	return out.map((chip) => {
		const same = out.filter((c) => c.label === chip.label);
		return same.length > 1 ? { ...chip, label: `${chip.label} ${same.indexOf(chip) + 1}` } : chip;
	});
}

/**
 * Where a chip dragged along the strip lands: its index in the chain once
 * moved, from the finger's x against the other chips' centres as they
 * stood at lift. Null for the instrument, which stays put; a place past
 * it clamps to its near side, as in the chain overview.
 */
export function stripDropIndex(centres: readonly number[], from: number, x: number, instrument: number | null): number | null {
	const before = centres.filter((c, i) => i !== from && c < x).length;
	return clampChainIndex({ from, to: before, count: centres.length, instrument });
}
