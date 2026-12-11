<script lang="ts">
	/**
	 * EffectRows — the FX section as two fixed rows of effects (ADR-563).
	 *
	 * Every effect has a place that never moves, as the FX grid's ghosts had
	 * (ADR-438), drawn with the chain's cells' faces (ADR-485): a quiet
	 * effect is a ghost the first drag on its control loads (ADR-167), a
	 * loaded one is live. One of each type per track; a second copy, a rack
	 * or a plug-in is the chain's, a tap away on the Chain button.
	 *
	 * Laid out by Ben in the Effect rows planner (2026-12-11): fourteen
	 * units across, an effect one or two of them wide, and Utility a column
	 * of its own at the right, both rows tall. The top row's first two
	 * places follow the track: Guitar and Bass on an audio track, Random
	 * and Arp on a MIDI one.
	 *
	 * The name bar at each place's foot is its switch, as on the chain's
	 * cells: a tap turns a loaded effect on and off, and loads a ghost.
	 */
	import type { Component } from 'svelte';
	import { setContext } from 'svelte';
	import { PICTURE_CONTEXT } from '$lib/components/v6/browser/devicePictures';
	import { getSlotByDeviceType, type DeviceTypeKey } from '$lib/config/fxGridLayout';
	import { provideFxScope } from '$lib/components/v6/central/fxScope';
	import { usePadChainRows } from '$lib/components/v6/central/usePadChainRows.svelte';
	import { activeDrumRackScope, selectedDrumRack } from '$lib/services/deviceViewRouter.svelte';
	import { trackHoldScope } from '$lib/stores/v6/trackHoldScope.svelte';
	import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
	import { press } from '$lib/actions/press';
	import { padTileLabel } from '$lib/services/drumVirtualMacros';
	import { rgbToHex, trackInk } from '$lib/utils/formatters/trackFormatters';
	import { paintModeReactive } from '$lib/utils/paintMode.svelte';
	import GuitarControl from './GuitarControl.svelte';
	import BassControl from './BassControl.svelte';
	import PitchControl from './PitchControl.svelte';
	import GlitchControl from './GlitchControl.svelte';
	import SquashControl from './SquashControl.svelte';
	import ControlTile from './ControlTile.svelte';
	import { EFFECT_ROWS, LABELS, LEAD, ROW_UNITS, type RowPlace } from './effectRowsLayout';

	interface Props {
		/** Show the whole chain in place of the rows. */
		onShowChain?: () => void;
	}
	let { onShowChain }: Props = $props();

	setContext(PICTURE_CONTEXT, true);

	// The pad the Drum Rack view has scoped, as the chain reads it: every
	// place resolves against the pad's chain while one is held or latched.
	const padScope = $derived(trackHoldScope.active ? null : activeDrumRackScope());
	usePadChainRows(() => selectedDrumRack()?.rackPath, () => padScope?.note);
	provideFxScope(() => padScope);
	const padInk = $derived(padScope && padScope.color !== null ? trackInk(rgbToHex(padScope.color), paintModeReactive()) : null);

	const scopeKey = $derived(padScope?.padPath ?? trackHoldScope.scopeKey());

	/** The tile a type is drawn with: its own where it has one, else its control's. */
	const OWN_TILES: Partial<Record<DeviceTypeKey, Component<any>>> = {
		guitar: GuitarControl,
		bass: BassControl,
		octave: PitchControl,
		glitchLoop: GlitchControl,
		squash: SquashControl
	};
	function tileOf(type: DeviceTypeKey): { Tile: Component<any>; position?: string } | null {
		if (OWN_TILES[type]) return { Tile: OWN_TILES[type]! };
		const slot = getSlotByDeviceType(type);
		if (slot) return { Tile: slot.component, position: slot.position };
		return null;
	}

	const lead = $derived(selectedTrackStore.trackType === 'audio' ? LEAD.audio : LEAD.midi);
	const places = $derived<RowPlace[]>([
		...lead.map((type, i) => ({ type, row: 1, col: 1 + i, span: 1, label: LABELS[type] })),
		...EFFECT_ROWS
	]);

	function slotOf(type: DeviceTypeKey) {
		return selectedTrackStore.getFxGridSlot(type, scopeKey);
	}

	function isOn(type: DeviceTypeKey): boolean {
		const device = slotOf(type).device;
		if (!device) return false;
		return (selectedTrackStore.paramValueArmed(selectedTrackStore.paramPath(device, 0)) ?? 1) > 0;
	}

	function headTap(type: DeviceTypeKey) {
		const slot = slotOf(type);
		if (slot.device) {
			const path = selectedTrackStore.paramPath(slot.device, 0);
			selectedTrackStore.setParamValue(path, isOn(type) ? 0 : 1);
		} else if (slot.state === 'ghost') {
			selectedTrackStore.loadFxGridDevice(type, scopeKey);
		}
	}
</script>

<div
	class="effect-rows"
	class:pad-scoped={padScope !== null}
	style:--row-units={ROW_UNITS}
	style={padInk ? `--scope-ink: ${padInk}` : undefined}
	data-debug="effect-rows"
	data-chain-scope={padScope?.note}
>
	{#each places as place (place.type)}
		{@const slot = slotOf(place.type)}
		{@const tile = tileOf(place.type)}
		<div
			class="place"
			class:ghost={slot.state === 'ghost'}
			class:loading={slot.state === 'loading'}
			class:off={!!slot.device && !isOn(place.type)}
			style:grid-row="{place.row} / span {place.rows ?? 1}"
			style:grid-column="{place.col} / span {place.span}"
			data-effect={place.type}
		>
			<div class="face" role="presentation">
				{#if tile}
					<tile.Tile device={slot.device} position={tile.position} />
				{:else}
					<ControlTile type={place.type} device={slot.device} />
				{/if}
			</div>
			<div
				class="head"
				role="button"
				tabindex="-1"
				aria-label="{slot.device ? (isOn(place.type) ? 'Turn off' : 'Turn on') : 'Load'} {place.label ?? place.type}"
				use:press={{ onPress: () => headTap(place.type), touchAction: 'none' }}
			>
				<span class="name" lang="en">{place.label}</span>
			</div>
		</div>
	{/each}
	{#if onShowChain}
		<button
			type="button"
			class="chain-button"
			style:grid-column="{ROW_UNITS + 1}"
			use:press={{ onPress: onShowChain, touchAction: 'none' }}
			aria-label="Show the whole chain"
			data-debug="effect-rows-chain"
		>Chain</button>
	{/if}
	{#if padScope}
		<div class="pad-chip scope-chip" aria-label="Effects of pad {padScope.note}">
			{padTileLabel(padScope.name) || `Pad ${padScope.note}`}
		</div>
	{/if}
</div>

<style>
	/* Fourteen units across and Utility's column after them; two rows, the
	   Chain button a short band over Utility. */
	.effect-rows {
		position: relative;
		isolation: isolate;
		display: grid;
		grid-template-columns: repeat(calc(var(--row-units) + 1), minmax(0, 1fr));
		grid-template-rows: minmax(0, 1fr) minmax(0, 1fr);
		gap: var(--spacing-xs) 8px;
		height: 100%;
		min-height: 0;
	}
	.pad-scoped {
		outline: 2px solid var(--scope-ink, var(--track-ink));
		outline-offset: -2px;
		border-radius: var(--cell-radius);
	}
	/* A place is a chain cell: a panel with its face over a name bar. */
	.place {
		position: relative;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		border: 1px solid var(--cell-line, var(--line));
		border-radius: var(--cell-radius, 2px);
		background: var(--piece-fill, var(--card));
		overflow: hidden;
		user-select: none;
	}
	.face {
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
	}
	.face > :global(*) {
		flex: 1 1 auto;
		min-width: 0;
		min-height: 0;
	}
	.head {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		height: calc(var(--strip-band-h, 56px) / 2);
		padding-inline: 6px;
		background: color-mix(in oklab, var(--amount, var(--track-ink)) 20%, transparent);
		cursor: pointer;
	}
	.name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.8125rem;
		font-weight: 600;
		color: var(--label, var(--foreground));
	}
	/* A ghost: dashed, its bar bare and its name grey, as a landing cell. */
	.place.ghost,
	.place.loading {
		border-style: dashed;
	}
	.place.ghost .head,
	.place.loading .head,
	.place.off .head {
		background: transparent;
	}
	.place.ghost .name,
	.place.loading .name,
	.place.off .name {
		color: var(--muted-foreground);
	}
	/* Off: the face drops to grey, as an off chain cell's does. */
	.place.off .face {
		filter: grayscale(1);
		opacity: 0.7;
	}
	/* The Chain button sits on Utility's top edge, over its face. */
	.chain-button {
		grid-row: 1;
		align-self: start;
		z-index: 2;
		height: calc(var(--strip-band-h, 56px) / 2);
		margin: 1px;
		border: none;
		border-bottom: 1px solid var(--line-strong);
		background: var(--secondary);
		color: var(--label, var(--foreground));
		font-size: 0.75rem;
		font-weight: 600;
		cursor: pointer;
	}
	.scope-chip {
		--chip-ink: var(--scope-ink, var(--track-ink));
		position: absolute;
		top: 6px;
		right: 6px;
		z-index: 3;
		pointer-events: none;
	}
</style>
