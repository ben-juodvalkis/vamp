<script lang="ts">
	/**
	 * The device view's top-left corner (ADR-564): the device's on/off and
	 * two arrows that move it along its chain. A tap on an arrow moves it
	 * one place; a hold past `holdMs` (300) moves it all the way to that
	 * end. It moves only among the devices it may stand beside
	 * (`deviceMove`), so an arrow with nowhere to go is dim. Drawn over the
	 * view, absolute, as the full-screen icon is in the other corner.
	 */
	import { press } from '$lib/actions/press';
	import { centralDisplayStore } from '$lib/stores/v6/centralDisplayStore.svelte';
	import { selectedTrackStore, type DeviceRecord, type SlotKey } from '$lib/stores/v6/selectedTrackStore.svelte';
	import { fxChainStore } from '$lib/stores/v6/fxChainStore.svelte';
	import { instrumentService } from '$lib/services/instrumentService';
	import { moveDevice } from '$lib/services/deviceMoveService';
	import { moveTarget, moveZone } from './deviceMove';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Power from '@lucide/svelte/icons/power';

	const HOLD_MS = 300;

	/**
	 * The device this view shows: the chain's pick for its type, else the one
	 * the view was opened with, else the type's slot on the selected track,
	 * which is what the view itself draws. The last is the common case after a
	 * track change: the view stays up holding the other track's device, and a
	 * tile tap on a view already showing does not hand it the new one.
	 */
	const device = $derived.by((): DeviceRecord | null => {
		const v = centralDisplayStore.view;
		if (v.type !== 'device' || !v.subType) return null;
		const chain = selectedTrackStore.devicesByPath;
		const onChain = (path: string | null | undefined) => (path ? (chain.find((d) => d.devicePath === path) ?? null) : null);
		const trackPath = selectedTrackStore.selectedTrackPath;
		return (
			onChain(fxChainStore.pickFor(trackPath, v.subType)) ??
			onChain(v.data?.device?.devicePath) ??
			onChain(selectedTrackStore.getFxGridSlot(v.subType as SlotKey).device?.devicePath)
		);
	});

	const zone = $derived(
		device ? moveZone(selectedTrackStore.devicesByPath, device.devicePath, (c) => instrumentService.isInstrumentClass(c)) : []
	);
	const target = (dir: -1 | 1, toEnd: boolean) => (device ? moveTarget(zone, device.devicePath, dir, toEnd) : null);

	function move(dir: -1 | 1, toEnd: boolean) {
		const to = target(dir, toEnd);
		if (device && to !== null) void moveDevice(device.devicePath, to).catch(() => {});
	}

	const onPath = $derived(device ? selectedTrackStore.paramPath(device, 0) : null);
	const isOn = $derived(onPath ? (selectedTrackStore.paramValueArmed(onPath) ?? 1) > 0 : false);

	/** A tap moves one place, a hold to the end, once: the hold fires while the finger is down. */
	function arrow(dir: -1 | 1) {
		let held = false;
		return {
			holdMs: HOLD_MS,
			touchAction: 'none',
			onHold: () => {
				held = true;
				move(dir, true);
			},
			onRelease: (info: { reason: string }) => {
				if (info.reason === 'up' && !held) move(dir, false);
				held = false;
			}
		};
	}
</script>

{#if device}
	<div class="corner-bar" data-central-corner>
		<button
			type="button"
			class="corner-btn power"
			class:on={isOn}
			aria-label={isOn ? `Turn ${device.name} off` : `Turn ${device.name} on`}
			aria-pressed={isOn}
			data-central-power
			use:press={{ onPress: () => onPath && selectedTrackStore.setParamValue(onPath, isOn ? 0 : 1), touchAction: 'none' }}
		>
			<Power class="h-4 w-4" />
		</button>
		<button
			type="button"
			class="corner-btn"
			class:idle={target(-1, false) === null}
			aria-label="Move {device.name} left"
			data-central-move="left"
			use:press={arrow(-1)}
		>
			<ChevronLeft class="h-5 w-5" />
		</button>
		<button
			type="button"
			class="corner-btn"
			class:idle={target(1, false) === null}
			aria-label="Move {device.name} right"
			data-central-move="right"
			use:press={arrow(1)}
		>
			<ChevronRight class="h-5 w-5" />
		</button>
	</div>
{/if}

<style>
	/* Top-left, over the view, as the full-screen icon sits top-right. */
	.corner-bar {
		position: absolute;
		top: 4px;
		left: 4px;
		z-index: 30;
		display: flex;
		gap: 2px;
	}
	.corner-btn {
		width: var(--height-touch, 44px);
		height: 36px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 1px solid var(--line-strong);
		border-radius: 2px;
		background: var(--card);
		color: var(--foreground);
		cursor: pointer;
	}
	.corner-btn.idle {
		opacity: 0.35;
	}
	/* On has no hue (ADR-544): a lit switch is the ON pair. */
	.corner-btn.power.on {
		background: var(--on-bg);
		color: var(--on-fg);
		border-color: var(--on-bg);
	}
</style>
