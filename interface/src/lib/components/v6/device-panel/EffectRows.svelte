<script lang="ts">
	/**
	 * EffectRows — the FX section as two fixed rows of effects (ADR-563).
	 *
	 * Every effect has a place that never moves, as the FX grid's ghosts had
	 * (ADR-438), drawn with the chain's cells' faces (ADR-485): a quiet
	 * effect is a ghost the first drag on its control loads (ADR-167), a
	 * loaded one is live. One of each type per track. The + in the top-right
	 * corner opens the palette's four rows of chips over the rows, for the
	 * effects with no place here (ADR-569); once on the track they, and
	 * every copy of an effect it holds twice, are chips in a slim strip over
	 * the rows (ADR-570), which is there only when there are any.
	 *
	 * Laid out by Ben in the Effect rows planner (2026-12-11): twelve
	 * units across, an effect one or two of them wide, Utility one of them
	 * at the top row's right end. The top row's first two
	 * places follow the track: Guitar and Bass on an audio track, Random
	 * and Arp on a MIDI one.
	 *
	 * Each place names itself inside its control, at the foot, as plain
	 * text (Ben, 2026-12-11): it is no switch. Device On is the central
	 * view's power button (ADR-564). A place is drawn in its family's ink,
	 * the palette chips' (dynamics gold, tone azure, …), not the track's.
	 */
	import type { Component } from 'svelte';
	import { setContext } from 'svelte';
	import { PICTURE_CONTEXT } from '$lib/components/v6/browser/devicePictures';
	import { getSlotByDeviceType, type DeviceTypeKey } from '$lib/config/fxGridLayout';
	import { provideFxScope } from '$lib/components/v6/central/fxScope';
	import { usePadChainRows } from '$lib/components/v6/central/usePadChainRows.svelte';
	import { activeDrumRackScope, selectedDrumRack } from '$lib/services/deviceViewRouter.svelte';
	import { v3Store, type DeviceRecord } from '$lib/stores/v3/normalized.svelte';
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
	import TileInk from './TileInk.svelte';
	import ExtrasStrip from './ExtrasStrip.svelte';
	import { effectExtras } from './effectExtras';
	import { padChainOf } from './chain/padChain';
	import { deviceIndexOf, withLanding } from './chain/chainCells';
	import { trackDeviceGlance } from '$lib/components/v6/tracks/composables/useTrackDevice.svelte';
	import { effectTypeOf, openEffectView } from '$lib/services/effectView.svelte';
	import { visibleDevices } from '$lib/config/hiddenDevices';
	import { DEVICE_PRESETS } from '$lib/config/devicePresets';
	import { centralDisplayStore } from '$lib/stores/v6/centralDisplayStore.svelte';
	import { fxChainStore } from '$lib/stores/v6/fxChainStore.svelte';
	import { landingEffects } from '$lib/stores/v6/landingEffects.svelte';
	import ChainPalette from './chain/ChainPalette.svelte';
	import { effectInkHex, type PaletteKind } from '$lib/services/effectPalette';
	import { EFFECT_ROWS, LABELS, LEAD, ROW_UNITS, UTILITY_PLACE, type RowPlace } from './effectRowsLayout';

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

	// The palette's kind follows the track a chip loads onto: a held strip's
	// while one is held, else the selected one (`addEffectToChain`).
	const loadPath = $derived(trackHoldScope.primary ?? selectedTrackStore.selectedTrackPath);
	const loadTrack = $derived(v3Store.tracks.get(loadPath));
	const paletteKind = $derived<PaletteKind>(
		padScope ? 'kit' : loadTrack && !loadTrack.isFoldable && !loadTrack.hasMidiInput && loadTrack.hasAudioInput ? 'audio' : 'instrument'
	);
	let rowsWidth = $state(0);

	// The strip of extras (ADR-570): the same chain's effects, its instrument
	// aside, with those on their way into it where Live will put them.
	const chainPath = $derived(padScope?.padPath ?? loadPath);
	const chainEffects = $derived.by(() => {
		if (padScope) return padChainOf(padScope).filter((d) => !d.instrument).map((d) => d.device);
		const glance = trackDeviceGlance(loadPath);
		const instrument = glance.kind === 'instrument' ? glance.headPath : null;
		return visibleDevices([...(loadTrack?.devices.values() ?? [])])
			.filter((d) => d.devicePath !== instrument)
			.sort((a, b) => deviceIndexOf(a.devicePath) - deviceIndexOf(b.devicePath));
	});
	const landing = $derived(
		landingEffects.inChain(chainPath).map((l) => ({
			device: {
				devicePath: landingEffects.ghostPath(chainPath, l.id),
				name: DEVICE_PRESETS[l.type].defaultName,
				className: DEVICE_PRESETS[l.type].expectedClassName,
				params: new Map(),
				properties: new Map()
			} as DeviceRecord
		}))
	);
	const landingPaths = $derived(new Set(landing.map((l) => l.device.devicePath)));
	const extras = $derived(effectExtras(withLanding(chainEffects, landing), places.map((p) => p.type), effectTypeOf));
	const hasExtras = $derived(extras.length > 0);
	/** The device whose view is up: the blue hand's, while a device view (or a pad's pane) shows. */
	const shownPath = $derived(
		centralDisplayStore.view.type === 'device' || padScope ? landingEffects.resolve(fxChainStore.appointed) : null
	);
	function openExtra(device: DeviceRecord) {
		// Under a held strip nothing opens: it would select that track in Live.
		if (trackHoldScope.active) return;
		openEffectView(device, { pickScope: chainPath, padScoped: !!padScope });
	}

	function slotOf(type: DeviceTypeKey) {
		return selectedTrackStore.getFxGridSlot(type, scopeKey);
	}

	function isOn(type: DeviceTypeKey): boolean {
		const device = slotOf(type).device;
		if (!device) return false;
		return (selectedTrackStore.paramValueArmed(selectedTrackStore.paramPath(device, 0)) ?? 1) > 0;
	}
</script>

<div
	class="effect-rows"
	class:pad-scoped={padScope !== null}
	class:has-extras={hasExtras}
	bind:clientWidth={rowsWidth}
	style:--row-units={ROW_UNITS}
	style={padInk ? `--scope-ink: ${padInk}` : undefined}
	data-debug="effect-rows"
	data-chain-scope={padScope?.note}
>
	{#if hasExtras}
		<div class="extras-row">
			<ExtrasStrip {extras} {shownPath} isLanding={(path) => landingPaths.has(path)} onOpen={openExtra} />
		</div>
	{/if}
	{#each places as place (place.type)}
		{@const slot = slotOf(place.type)}
		{@const tile = tileOf(place.type)}
		<div
			class="place"
			class:ghost={slot.state === 'ghost'}
			class:loading={slot.state === 'loading'}
			class:off={!!slot.device && !isOn(place.type)}
			style:grid-row={place.row + (hasExtras ? 1 : 0)}
			style:grid-column="{place.col} / span {place.span}"
			style:--family-ink={effectInkHex(place.type)}
			data-effect={place.type}
		>
			<TileInk ink={effectInkHex(place.type)} narrow={place.span === 1}>
				<div class="face" role="presentation">
					{#if tile}
						<tile.Tile device={slot.device} position={tile.position} />
					{:else}
						<ControlTile type={place.type} device={slot.device} />
					{/if}
				</div>
			</TileInk>
			<div class="name-tag">
				<span class="name" lang="en">{place.label}</span>
			</div>
		</div>
	{/each}
	{#if onShowChain}
		<button
			type="button"
			class="chain-button"
			style:grid-column={UTILITY_PLACE.col}
			style:grid-row={UTILITY_PLACE.row + (hasExtras ? 1 : 0)}
			use:press={{ onPress: onShowChain, touchAction: 'none' }}
			aria-label="Show the whole chain"
			data-debug="effect-rows-chain"
		>Chain</button>
	{/if}
	<ChainPalette kind={paletteKind} corner width={rowsWidth} />
	{#if padScope}
		<div class="pad-chip scope-chip" aria-label="Effects of pad {padScope.note}">
			{padTileLabel(padScope.name) || `Pad ${padScope.note}`}
		</div>
	{/if}
</div>

<style>
	/* Eleven units across, two rows; the Chain button a short band over
	   Utility, wherever its place is. */
	.effect-rows {
		position: relative;
		isolation: isolate;
		/* The palette's ghosts, as the chain sets them. */
		--ghost-radius: 4px;
		--ghost-line: color-mix(in oklab, var(--fg-tertiary) 45%, transparent);
		--ghost-line-strong: color-mix(in oklab, var(--fg-tertiary) 70%, transparent);
		display: grid;
		grid-template-columns: repeat(var(--row-units), minmax(0, 1fr));
		grid-template-rows: minmax(0, 1fr) minmax(0, 1fr);
		gap: var(--spacing-xs) 8px;
		height: 100%;
		min-height: 0;
	}
	/* The strip of extras: a slim first row, clear of the + at its end. */
	.effect-rows.has-extras {
		--corner-h: 32px;
		grid-template-rows: var(--corner-h) minmax(0, 1fr) minmax(0, 1fr);
	}
	.extras-row {
		grid-column: 1 / -1;
		grid-row: 1;
		min-width: 0;
		display: grid;
		margin-right: 44px;
	}
	.has-extras:has(.scope-chip) .extras-row {
		margin-right: 140px;
	}
	.pad-scoped {
		outline: 2px solid var(--scope-ink, var(--track-ink));
		outline-offset: -2px;
		border-radius: var(--cell-radius);
	}
	/* A place is a chain cell's panel, its name inside the face. */
	.place {
		position: relative;
		/* Nothing raised in a face (a pad's dot) draws over the open palette. */
		isolation: isolate;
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
	/* The name sits inside the control, at its foot, and takes no touch. */
	.name-tag {
		position: absolute;
		left: 50%;
		bottom: 4px;
		transform: translateX(-50%);
		z-index: 4;
		max-width: calc(100% - 8px);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0 4px;
		pointer-events: none;
	}
	.name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.6875rem;
		font-weight: 600;
		color: var(--label, var(--foreground));
	}
	/* A ghost: dashed, its name grey, as a landing cell. */
	.place.ghost,
	.place.loading {
		border-style: dashed;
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
		/* Clear of the +. */
		right: 44px;
		z-index: 3;
		pointer-events: none;
	}
</style>
