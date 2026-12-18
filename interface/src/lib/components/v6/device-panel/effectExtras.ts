/**
 * The effects the fixed rows cannot reach (ADR-570): the strip of extras
 * above them lists these. A device is an extra when no place is its type's,
 * or when the chain holds several of a placed type: then every copy is
 * listed, since a tap on one makes it the copy its place controls, and a
 * list of only the others would swap under the finger.
 */
import constants from '$config/constants.json';
import { DEVICE_PRESETS } from '$lib/config/devicePresets';
import type { DeviceTypeKey } from '$lib/config/fxGridLayout';
import { chipFamily, paletteLabel } from '$lib/services/effectPalette';
import { matchesSlot } from '$lib/utils/deviceSlotMatch';

interface Device {
	devicePath: string;
	className: string;
	name: string;
}

export interface Extra<D extends Device> {
	/** Stable across Live's renumbering: class, name and which of those it is. */
	key: string;
	device: D;
	/** Its `DEVICE_PRESETS` type, or null for a rack, a plug-in or a Max device with none. */
	type: string | null;
	/** The chip's short name, numbered where several share it. */
	label: string;
	family: string | undefined;
}

const WHEELS = constants.devices.midiWheels;

/** Devices with a control of their own elsewhere: Permute (the strips), the wheels. */
function hasOwnHome(d: Device, type: string | null): boolean {
	return type === 'sequencer' || (d.className === WHEELS.className && d.name === WHEELS.deviceName);
}

/** `devices` in chain order, the instrument left out; `typeOf` is `effectTypeOf`. */
export function effectExtras<D extends Device>(
	devices: readonly D[],
	placed: readonly DeviceTypeKey[],
	typeOf: (d: Device) => string | null
): Extra<D>[] {
	const placeOf = (d: Device) => placed.find((t) => matchesSlot(d, DEVICE_PRESETS[t])) ?? null;
	const places = devices.map(placeOf);
	const seen = new Map<string, number>();
	const out: Extra<D>[] = [];
	devices.forEach((device, i) => {
		const sig = `${device.className}|${device.name}`;
		const nth = seen.get(sig) ?? 0;
		seen.set(sig, nth + 1);
		const place = places[i];
		if (place && places.filter((p) => p === place).length === 1) return;
		const type = place ?? typeOf(device);
		if (hasOwnHome(device, type)) return;
		const named = { name: device.name, preset: type ?? undefined };
		out.push({ key: `${sig}|${nth}`, device, type, label: paletteLabel(named), family: chipFamily(named) });
	});
	return out.map((extra) => {
		const same = out.filter((e) => e.label === extra.label);
		return same.length > 1 ? { ...extra, label: `${extra.label} ${same.indexOf(extra) + 1}` } : extra;
	});
}
