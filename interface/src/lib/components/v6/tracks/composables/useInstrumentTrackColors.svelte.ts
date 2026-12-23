/**
 * useInstrumentTrackColors — every track wears its instrument's colour
 * (ADR-545). Mounted once, by the root layout.
 *
 * Watches each track's instrument TYPE, the one the strip's device band
 * reads (`trackDeviceGlance`), and colours a track when:
 * - the app loaded an instrument onto it (`takePendingInstrumentColor`),
 *   once the device is in the tree, whether or not the type changed;
 * - its type changed while the app watched, a load in Live included, or a
 *   new track arrived holding one.
 * A track with no instrument goes by its amp (`ampOf`, ADR-583), so the
 * Guitar/Bass switch is a change of type like any other.
 * The first tree is the baseline: opening a set recolours nothing. A tree
 * that empties (a reconnect) keeps the baseline, so the same set coming
 * back recolours nothing either.
 */

import { untrack } from 'svelte';
import { v3Store } from '$lib/stores/v3/normalized.svelte';
import { applyInstrumentColor, takePendingInstrumentColor, type TrackSound } from '$lib/services/trackColoring';
import { DEVICE_PRESETS } from '$lib/config/devicePresets';
import { matchesSlot } from '$lib/utils/deviceSlotMatch';
import { GUITAR_BASS, isBassChain } from '$lib/components/v6/device-panel/deviceControls';
import { trackDeviceGlance } from './useTrackDevice.svelte';

/** The amp a track plays through: a Guitar/Bass rack's by its switch, an older Guitar's or Bass Amp's by its name. */
export function ampOf(trackPath: string): TrackSound | null {
	const devices = [...(v3Store.tracks.get(trackPath)?.devices.values() ?? [])];
	const rack = devices.find((d) => matchesSlot(d, DEVICE_PRESETS.guitar));
	if (rack) return isBassChain(rack.params.get(`${rack.devicePath}/params/${GUITAR_BASS.chain}`)?.value) ? 'amp:bass' : 'amp:guitar';
	return devices.some((d) => matchesSlot(d, DEVICE_PRESETS.bass)) ? 'amp:bass' : null;
}

/** One pass over the tracks: what to colour. Pure but for the pending marks; exported for tests. */
export function instrumentColorPass(
	seen: Map<string, TrackSound | null>,
	tracks: ReadonlyArray<readonly [string, TrackSound | null]>,
	baselined: boolean
): string[] {
	const recolour: string[] = [];
	for (const [path, type] of tracks) {
		const had = seen.has(path);
		const prev = seen.get(path) ?? null;
		seen.set(path, type);
		if (type === null) continue;
		const pending = takePendingInstrumentColor(path);
		if (!baselined) continue;
		if (pending || !had || prev !== type) recolour.push(path);
	}
	return recolour;
}

export function useInstrumentTrackColors(): void {
	const seen = new Map<string, TrackSound | null>();
	let baselined = false;

	// A string, so a param moving on some rack does not re-run the pass.
	const key = $derived.by(() =>
		[...v3Store.tracks.keys()]
			.filter((path) => path.startsWith('tracks/'))
			.map((path) => `${path}=${trackDeviceGlance(path).instrumentType ?? ampOf(path) ?? ''}`)
			.join('|')
	);

	$effect(() => {
		const current = key;
		untrack(() => {
			if (!current) return;
			const tracks = current.split('|').map((entry) => {
				const [path, type] = entry.split('=');
				return [path, (type || null) as TrackSound | null] as const;
			});
			const types = new Map(tracks);
			for (const path of instrumentColorPass(seen, tracks, baselined)) {
				applyInstrumentColor(path, types.get(path) ?? null);
			}
			baselined = true;
		});
	});
}
