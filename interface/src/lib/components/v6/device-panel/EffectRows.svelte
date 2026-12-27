<script lang="ts">
	/**
	 * EffectRows — the FX section as two fixed rows of effects (ADR-563).
	 *
	 * Every effect has a place that never moves, as the FX grid's ghosts had
	 * (ADR-438), drawn with the chain's cells' faces (ADR-485): a quiet
	 * effect is a ghost the first drag on its control loads (ADR-167), a
	 * loaded one is live. One of each type per track. Over the rows stands
	 * the chain strip (ADR-576): every device on the chain a chip, a tap
	 * opening its view and a drag moving it. The empty space after the chips
	 * is the +, which opens the palette's four rows of chips over the rows
	 * (ADR-569).
	 *
	 * Laid out by Ben in the Effect rows planner (2026-12-11): twelve
	 * units across, an effect one or two of them wide, Utility one of them
	 * at the top row's right end. The top row's first two
	 * places follow the track: Pedal and the amp on an audio track, Random
	 * and Arp on a MIDI one.
	 *
	 * Each place names itself inside its control, at the foot, as plain
	 * text (Ben, 2026-12-11): it is no switch. Device On is the central
	 * view's power button (ADR-564). A place is drawn in its family's ink,
	 * the palette chips' (dynamics gold, tone azure, …), not the track's;
	 * a loaded amp in its own name and colour (`ampFace`).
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
	import ChainStrip from './ChainStrip.svelte';
	import { stripChips, type StripChip } from './chainStrip';
	import { padChainOf } from './chain/padChain';
	import { deviceIndexOf, isMidiEffectClass } from './chain/chainCells';
	import { ChainReorder } from './chain/useChainReorder.svelte';
	import { arrange, liveChainIndex } from '$lib/utils/chainDrop';
	import { moveDevice } from '$lib/services/deviceMoveService';
	import { onDestroy, untrack } from 'svelte';
	import { trackDeviceGlance } from '$lib/components/v6/tracks/composables/useTrackDevice.svelte';
	import { effectTypeOf, openEffectView } from '$lib/services/effectView.svelte';
	import { visibleDevices } from '$lib/config/hiddenDevices';
	import { DEVICE_PRESETS } from '$lib/config/devicePresets';
	import { centralDisplayStore } from '$lib/stores/v6/centralDisplayStore.svelte';
	import { fxChainStore } from '$lib/stores/v6/fxChainStore.svelte';
	import { landingEffects } from '$lib/stores/v6/landingEffects.svelte';
	import ChainPalette from './chain/ChainPalette.svelte';
	import { effectInkHex, type PaletteKind } from '$lib/services/effectPalette';
	import { GUITAR_BASS } from './deviceControls';
	import { ampFace, ampPlace, EFFECT_ROWS, LEAD, ROW_UNITS, UTILITY_PLACE, type RowPlace } from './effectRowsLayout';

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
		...lead.map((place) => ampPlace(place, (type) => !!slotOf(type).device)),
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

	// The chain strip (ADR-576): the same chain's devices, the instrument
	// among them, with those on their way into it where Live will put them.
	const chainPath = $derived(padScope?.padPath ?? loadPath);
	const glance = $derived(trackDeviceGlance(loadPath));
	const instrumentMark = $derived(
		!padScope && loadTrack && glance.kind === 'instrument' ? { glance, ink: trackInk(rgbToHex(loadTrack.color), paintModeReactive()) } : null
	);
	const chainDevices = $derived.by(() => {
		if (padScope) {
			const pad = padChainOf(padScope);
			return { devices: pad.map((d) => d.device), instrument: pad.find((d) => d.instrument)?.device.devicePath ?? null };
		}
		const devices = visibleDevices([...(loadTrack?.devices.values() ?? [])]).sort(
			(a, b) => deviceIndexOf(a.devicePath) - deviceIndexOf(b.devicePath)
		);
		return { devices, instrument: glance.kind === 'instrument' ? glance.headPath : null };
	});
	const liveChips = $derived(stripChips(chainDevices.devices, chainDevices.instrument, effectTypeOf));
	type Chip = StripChip<DeviceRecord> & { landing?: boolean };
	const landingChips = $derived<Chip[]>(
		stripChips(
			landingEffects.inChain(chainPath).map(
				(l) =>
					({
						devicePath: landingEffects.ghostPath(chainPath, l.id),
						name: DEVICE_PRESETS[l.type].defaultName,
						className: DEVICE_PRESETS[l.type].expectedClassName,
						params: new Map(),
						properties: new Map()
					}) as DeviceRecord
			),
			null,
			effectTypeOf
		).map((c) => ({ ...c, key: `landing|${c.path}`, landing: true }))
	);

	// Drops Live has not shown yet: the order held on screen, one move on the wire.
	const reorder = new ChainReorder(
		() => liveChips,
		(path, to, drawn) => moveDevice(path, liveChainIndex(drawn, to)),
		2000
	);
	onDestroy(() => reorder.destroy());
	$effect(() => {
		chainPath;
		untrack(() => reorder.reset());
	});
	const chips = $derived.by<Chip[]>(() => {
		const settled = (reorder.state.desired && arrange(liveChips, reorder.state.desired)) || liveChips;
		// A MIDI effect lands before the first device that is not one; any other at the end.
		const out: Chip[] = [...settled];
		for (const chip of landingChips) {
			const at = isMidiEffectClass(chip.device.className) ? out.findIndex((c) => !isMidiEffectClass(c.device.className)) : -1;
			out.splice(at < 0 ? out.length : at, 0, chip);
		}
		return out;
	});
	/** The device whose view is up: the blue hand's while a device view (or a pad's pane) shows; the instrument's view, the instrument. */
	const shownPath = $derived(
		centralDisplayStore.view.type === 'device' || padScope
			? landingEffects.resolve(fxChainStore.appointed)
			: centralDisplayStore.view.type === 'instrument'
				? chainDevices.instrument
				: null
	);
	function openChip(chip: Chip) {
		// Under a held strip nothing opens: it would select that track in Live.
		if (trackHoldScope.active || chip.landing) return;
		if (chip.instrument) {
			// A pad's instrument is what the Drum Rack view already shows.
			if (padScope) return;
			fxChainStore.appoint(chip.path, { force: true });
			if (glance.instrumentViewType) {
				centralDisplayStore.setView('instrument', glance.instrumentViewType, { instrument: glance.instrument });
				return;
			}
		}
		openEffectView(chip.device, { pickScope: chainPath, padScoped: !!padScope });
	}
	let chipsEnd = $state(0);

	function slotOf(type: DeviceTypeKey) {
		return selectedTrackStore.getFxGridSlot(type, scopeKey);
	}

	/** A place's name and ink: its type's, or a loaded amp's. */
	function faceOf(place: RowPlace, device: DeviceRecord | null | undefined): { label?: string; ink?: string } {
		if (place.type === 'bass') return ampFace(127);
		if (place.type === 'guitar' && device) {
			return ampFace(selectedTrackStore.paramValueArmed(selectedTrackStore.paramPath(device, GUITAR_BASS.chain)));
		}
		return { label: place.label, ink: effectInkHex(place.type) };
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
	bind:clientWidth={rowsWidth}
	style:--row-units={ROW_UNITS}
	style={padInk ? `--scope-ink: ${padInk}` : undefined}
	data-debug="effect-rows"
	data-chain-scope={padScope?.note}
>
	<div class="strip-row">
		<!-- A strip per chain: a drag must not outlive a change of track or pad. -->
		{#key chainPath}
			<ChainStrip {chips} {shownPath} {instrumentMark} onOpen={openChip} onReorder={(order) => reorder.drop(order)} bind:chipsEnd />
		{/key}
	</div>
	{#each places as place (place.type)}
		{@const slot = slotOf(place.type)}
		{@const tile = tileOf(place.type)}
		{@const face = faceOf(place, slot.device)}
		<div
			class="place"
			class:ghost={slot.state === 'ghost'}
			class:loading={slot.state === 'loading'}
			class:off={!!slot.device && !isOn(place.type)}
			style:grid-row={place.row + 1}
			style:grid-column="{place.col} / span {place.span}"
			style:--family-ink={face.ink}
			data-effect={place.type}
		>
			<TileInk ink={face.ink} narrow={place.span === 1}>
				<div class="face" role="presentation">
					{#if tile}
						<tile.Tile device={slot.device} position={tile.position} />
					{:else}
						<ControlTile type={place.type} device={slot.device} />
					{/if}
				</div>
			</TileInk>
			<div class="name-tag">
				<span class="name" lang="en">{face.label}</span>
			</div>
		</div>
	{/each}
	{#if onShowChain}
		<button
			type="button"
			class="chain-button"
			style:grid-column={UTILITY_PLACE.col}
			style:grid-row={UTILITY_PLACE.row + 1}
			use:press={{ onPress: onShowChain, touchAction: 'none' }}
			aria-label="Show the whole chain"
			data-debug="effect-rows-chain"
		>Chain</button>
	{/if}
	<ChainPalette kind={paletteKind} corner width={rowsWidth} cornerLeft={chipsEnd} />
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
		/* The chain strip a slim first row (ADR-576), the rows under it. */
		--corner-h: 32px;
		grid-template-rows: var(--corner-h) minmax(0, 1fr) minmax(0, 1fr);
		gap: var(--spacing-xs) 8px;
		height: 100%;
		min-height: 0;
	}
	.strip-row {
		grid-column: 1 / -1;
		grid-row: 1;
		min-width: 0;
		display: grid;
		/* Room for the + after the last chip. */
		margin-right: 44px;
	}
	.strip-row:has(~ .scope-chip) {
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
		/* At the strip's right end, over the +'s space; a tap falls through to it. */
		right: 8px;
		z-index: 3;
		pointer-events: none;
	}
</style>
