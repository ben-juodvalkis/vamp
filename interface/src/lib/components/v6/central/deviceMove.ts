/**
 * Where a central view's arrows move its device (ADR-564): one place along
 * its chain on a tap, to the end on a hold. A device moves only among the
 * devices it may stand beside: a MIDI effect among the MIDI effects, an
 * audio effect among the audio effects, so it never crosses the
 * instrument. Hidden devices (`hiddenDevices`) are stepped over. The
 * answer is Live's own index, for `moveDevice`.
 */
import { isHiddenFromChain } from '$lib/config/hiddenDevices';
import { isMidiEffectClass } from '$lib/components/v6/device-panel/chain/chainCells';

export interface ChainDevice {
	devicePath: string;
	className: string;
	name: string;
}

const indexOf = (path: string) => Number(/\/devices\/(\d+)$/.exec(path)?.[1] ?? NaN);

/** The devices `path` may move among, in Live's order, itself included; empty for one that does not move. */
export function moveZone<T extends ChainDevice>(devices: readonly T[], path: string, isInstrument: (className: string) => boolean): T[] {
	const self = devices.find((d) => d.devicePath === path);
	if (!self || isInstrument(self.className)) return [];
	const midi = isMidiEffectClass(self.className);
	return devices
		.filter((d) => !isHiddenFromChain(d) && !isInstrument(d.className) && isMidiEffectClass(d.className) === midi)
		.sort((a, b) => indexOf(a.devicePath) - indexOf(b.devicePath));
}

/** Live's index to move `path` to, or null where it already is as far as it goes. */
export function moveTarget(zone: readonly ChainDevice[], path: string, dir: -1 | 1, toEnd: boolean): number | null {
	const at = zone.findIndex((d) => d.devicePath === path);
	if (at < 0) return null;
	const to = toEnd ? (dir < 0 ? 0 : zone.length - 1) : at + dir;
	if (to === at || to < 0 || to >= zone.length) return null;
	return indexOf(zone[to].devicePath);
}
