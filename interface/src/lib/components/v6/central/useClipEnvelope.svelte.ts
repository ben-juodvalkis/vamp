/**
 * Clip Envelope behind the Clip view's Attack and Release knobs (ADR-572):
 * a volume envelope on every note or transient of the playing clip.
 *
 * Not on a track until a knob first moves. That drag loads it through
 * `device/load`, which lands it ahead of the track's audio effects, and what
 * the drag reached is written once Live shows the device. Found by name, so
 * moving it along the chain never loses it. Until then the knobs read the
 * device's own defaults, where it changes nothing.
 */
import { onDestroy, untrack } from 'svelte';
import constants from '$config/constants.json';
import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
import { addPresetToChain } from '$lib/services/deviceMoveService';

const ENVELOPE = constants.devices.clipEnvelope;
/** A load that never lands lets the next drag try again after this. */
const LOAD_TIMEOUT_MS = 5000;

const KNOBS = {
	attack: { param: ENVELOPE.attackParam, rest: 0 },
	release: { param: ENVELOPE.releaseParam, rest: 100 }
} as const;
export type EnvelopeKnob = keyof typeof KNOBS;

export function useClipEnvelope() {
	const device = $derived(
		selectedTrackStore.devicesByPath.find(
			(d) => d.className === ENVELOPE.className && d.name === ENVELOPE.deviceName
		)
	);

	function pathOf(knob: EnvelopeKnob): string | undefined {
		for (const p of device?.params.values() ?? []) {
			if (p.name === KNOBS[knob].param) return p.paramPath;
		}
		return undefined;
	}

	// What the knobs were dragged to before the device arrived, and the track
	// its load was sent for (the frames that follow send no second load).
	let pending = $state<Partial<Record<EnvelopeKnob, number>>>({});
	let loadFor: string | null = null;
	let timer: ReturnType<typeof setTimeout> | null = null;

	function reset() {
		pending = {};
		loadFor = null;
		if (timer) clearTimeout(timer);
		timer = null;
	}

	// The device arrived: the dragged values go on at once.
	$effect(() => {
		const waiting = (Object.keys(pending) as EnvelopeKnob[]).map((knob) => ({
			path: pathOf(knob),
			value: pending[knob]
		}));
		if (!waiting.length || waiting.some((w) => !w.path)) return;
		untrack(() => {
			for (const { path, value } of waiting) void selectedTrackStore.setParamValue(path!, value!);
			reset();
		});
	});

	// Another track: whatever was waiting belonged to the last one.
	$effect(() => {
		void selectedTrackStore.selectedTrackPath;
		untrack(reset);
	});

	onDestroy(reset);

	return {
		/** False while the track has no Clip Envelope: the knobs are ghosts. */
		get loaded() {
			return device !== undefined;
		},
		value(knob: EnvelopeKnob): number {
			const path = pathOf(knob);
			return (path ? selectedTrackStore.paramValueArmed(path) : pending[knob]) ?? KNOBS[knob].rest;
		},
		set(knob: EnvelopeKnob, value: number) {
			const path = pathOf(knob);
			if (path) {
				void selectedTrackStore.setParamValue(path, value);
				return;
			}
			const trackPath = selectedTrackStore.selectedTrackPath;
			if (!trackPath) return;
			pending[knob] = value;
			if (loadFor === trackPath) return;
			loadFor = trackPath;
			timer = setTimeout(reset, LOAD_TIMEOUT_MS);
			addPresetToChain(trackPath, '', '', `place:${ENVELOPE.place}`, ENVELOPE.rel).catch(reset);
		}
	};
}
