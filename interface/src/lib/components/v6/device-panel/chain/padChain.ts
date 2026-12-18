/** A scoped pad's chain in Live's order: its instrument and effects, hidden devices left out. */
import { isHiddenFromChain } from '$lib/config/hiddenDevices';
import { DEVICE_TYPE_INSTRUMENT, VM_PAD_FX, parseVmPadFx } from '$lib/services/drumVirtualMacros';
import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
import type { DeviceRecord } from '$lib/stores/v3/normalized.svelte';

export function padChainOf(scope: { rackPath: string; padPath: string; note: number }): { device: DeviceRecord; instrument: boolean }[] {
	const fx = parseVmPadFx(selectedTrackStore.propertyValue(scope.rackPath, VM_PAD_FX))?.get(scope.note) ?? [];
	// The records where the pad's row has sent them, else the summary's name and class.
	const records = new Map(selectedTrackStore.padDevices(scope.padPath).map((d) => [d.devicePath, d]));
	return fx.filter((d) => !isHiddenFromChain(d)).map((d) => {
		const devicePath = `${scope.padPath}/devices/${d.index}`;
		const device: DeviceRecord = records.get(devicePath) ?? {
			devicePath,
			name: d.name,
			className: d.className,
			params: new Map(),
			properties: new Map()
		};
		return { device, instrument: d.type === DEVICE_TYPE_INSTRUMENT };
	});
}
