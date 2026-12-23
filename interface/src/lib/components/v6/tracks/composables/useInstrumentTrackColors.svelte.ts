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
 * Guitar/Bass switch is a change of type like any other. An audio track's name
 * follows that switch too (`ampRename`).
 * The first tree is the baseline: opening a set recolours nothing. A tree
 * that empties (a reconnect) keeps the baseline, so the same set coming
 * back recolours nothing either.
 */

import { untrack } from 'svelte';
import { v3Store } from '$lib/stores/v3/normalized.svelte';
import { applyInstrumentColor, takePendingInstrumentColor, type TrackSound } from '$lib/services/trackColoring';
import { setTrackName } from '$lib/services/trackCommands';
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

/** What a track was at the last look: its sound and its name. */
export interface TrackLook {
	type: TrackSound | null;
	name: string;
}

/**
 * The name a track takes when its amp is switched, or `null` to keep its own.
 * Tracks are known by position, so another amp track sliding into this one's
 * place reads as a switch; its name differs, and it keeps it. A rack that
 * lands already on Bass (the switch tapped before it loaded) was named Guitar
 * by the load.
 */
export function ampRename(prev: TrackLook | undefined, now: TrackLook): string | null {
	if (!prev || prev.type === now.type) return null;
	if (now.type !== 'amp:bass' && now.type !== 'amp:guitar') return null;
	const name = now.type === 'amp:bass' ? 'Bass' : 'Guitar';
	if (now.name === name) return null;
	if (prev.type === null) return name === 'Bass' && now.name === 'Guitar' ? name : null;
	const switched = prev.type === 'amp:bass' || prev.type === 'amp:guitar';
	return switched && prev.name === now.name ? name : null;
}

export function useInstrumentTrackColors(): void {
	const seen = new Map<string, TrackSound | null>();
	const looks = new Map<string, TrackLook>();
	let baselined = false;

	// A string, so a param moving on some rack does not re-run the pass.
	const key = $derived.by(() =>
		JSON.stringify(
			[...v3Store.tracks.values()]
				.filter(({ trackPath }) => trackPath.startsWith('tracks/'))
				.map(({ trackPath, name }) => [trackPath, trackDeviceGlance(trackPath).instrumentType ?? ampOf(trackPath), name])
		)
	);

	$effect(() => {
		const rows = JSON.parse(key) as [string, TrackSound | null, string][];
		untrack(() => {
			if (rows.length === 0) return;
			const types = new Map(rows.map(([path, type]) => [path, type] as const));
			for (const path of instrumentColorPass(seen, [...types], baselined)) {
				applyInstrumentColor(path, types.get(path) ?? null);
			}
			for (const [path, type, name] of rows) {
				const now = { type, name };
				const rename = ampRename(looks.get(path), now);
				looks.set(path, now);
				// A MIDI track is named for what it plays, not for its amp.
				const track = v3Store.tracks.get(path);
				if (rename && track?.hasAudioInput && !track.hasMidiInput) setTrackName(path, rename);
			}
			baselined = true;
		});
	});
}
