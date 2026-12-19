<script lang="ts">
	/**
	 * The Shuffle view (ADR-567): the playing clip cut into slices and played
	 * back in another order. Columns are the steps as they play, left to right;
	 * rows are the clip's slices, the first at the bottom. The rising diagonal
	 * is the clip as it is. A flat row repeats a slice, a falling line plays
	 * them backwards in order.
	 *
	 * One slice a step, so a finger drawn across the grid draws the order. A
	 * tap on a lit cell turns its step off: an empty column is silent
	 * (ADR-569), and any cell in it turns it on again. The
	 * steps are the track Permute's `Slice` parameters; the surface moves the
	 * clip's playback position (`sequencer_slices.py`) and never edits it.
	 *
	 * The row under the grid puts a step an octave up (ADR-570), in the Permute
	 * view's own pitch row.
	 *
	 * The row above it ratchets a step (ADR-573): the step plays its slice two,
	 * three or four times, drawn as that many blocks. A finger dragged up a
	 * cell makes the repeats finer, dragged down fewer, down to one: off.
	 *
	 * The grid and its two rows are one family: each a framed well, a step
	 * that is off hatched down the grid. Dice and Reset are round one-shots;
	 * Permute, under them, is the way back.
	 *
	 * Temperature (ADR-568) plays variations of the drawn order without
	 * changing it: the grid keeps showing what was drawn, and the bright cell
	 * in the playing column is the slice that sounds.
	 */
	import { sequencerStore, DIVISION_OPTIONS } from '$lib/stores/v6/sequencerStore.svelte';
	import { centralDisplayStore } from '$lib/stores/v6/centralDisplayStore.svelte';
	import { selectedAmountScheme } from '$lib/utils/selectedTrackInk';
	import { PERMUTE_MAX_STEPS } from '$lib/config/permuteLayout';
	import { press } from '$lib/actions/press';
	import DeviceSlider from '$lib/components/v6/device-panel/DeviceSlider.svelte';
	import SequencerPatternGrid from '$lib/components/v6/clips/SequencerPatternGrid.svelte';
	import SectionDivider from '../SectionDivider.svelte';
	import Dices from '@lucide/svelte/icons/dices';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';

	const MIN_LENGTH = 2;
	const LENGTHS = PERMUTE_MAX_STEPS - MIN_LENGTH;
	const RATES = DIVISION_OPTIONS.length - 1;

	let length = $derived(Math.max(MIN_LENGTH, Math.round(sequencerStore.sliceLength)));
	let steps = $derived(sequencerStore.sliceSteps);
	let current = $derived(sequencerStore.isPlaying ? sequencerStore.sliceCurrentStep : -1);
	let played = $derived(sequencerStore.slicePlayed);
	let temperature = $derived(sequencerStore.sliceTemperature);
	let scheme = $derived(selectedAmountScheme());
	let rateLabel = $derived(DIVISION_OPTIONS[Math.round(sequencerStore.sliceRate)]?.label ?? '');

	// Edits made before the track had a Permute land on it once it loads, as
	// the Permute view's do.
	let device = $derived(sequencerStore.sliceDevice);
	$effect(() => {
		if (!device) sequencerStore.resetToGhost();
		else if (sequencerStore.isLoading) sequencerStore.onDeviceLoaded(device);
	});

	// The grid is one surface: each finger paints the cell it is over, and a
	// quick drag fills the columns it crossed between two moves.
	let grid = $state<HTMLDivElement>();
	const fingers = new Map<number, { col: number; row: number }>();
	// Fingers that came down on a lit cell and have not left it: a tap, so far.
	const onLit = new Set<number>();

	function cellAt(e: PointerEvent): { col: number; row: number } | null {
		const box = grid?.getBoundingClientRect();
		if (!box || box.width <= 0 || box.height <= 0) return null;
		const clamp = (v: number) => Math.max(0, Math.min(length - 1, Math.floor(v * length)));
		return { col: clamp((e.clientX - box.left) / box.width), row: clamp((box.bottom - e.clientY) / box.height) };
	}

	function paint(id: number, to: { col: number; row: number }) {
		const from = fingers.get(id) ?? to;
		fingers.set(id, to);
		if (from !== to && from.col === to.col && from.row === to.row) return;
		const span = Math.abs(to.col - from.col);
		for (let i = span ? 1 : 0; i <= span; i++) {
			const t = span ? i / span : 1;
			const col = from.col + Math.sign(to.col - from.col) * i;
			sequencerStore.handleSliceSet(col, Math.round(from.row + (to.row - from.row) * t));
		}
	}

	function onDown(e: PointerEvent) {
		const cell = cellAt(e);
		if (!cell) return;
		e.preventDefault();
		grid?.setPointerCapture?.(e.pointerId);
		if (steps[cell.col] === cell.row) {
			fingers.set(e.pointerId, cell);
			onLit.add(e.pointerId);
		} else paint(e.pointerId, cell);
	}
	function onMove(e: PointerEvent) {
		if (!fingers.has(e.pointerId)) return;
		const cell = cellAt(e);
		if (!cell) return;
		const from = fingers.get(e.pointerId)!;
		if (cell.col !== from.col || cell.row !== from.row) onLit.delete(e.pointerId);
		paint(e.pointerId, cell);
	}
	function onUp(e: PointerEvent) {
		const cell = fingers.get(e.pointerId);
		if (cell && onLit.has(e.pointerId)) sequencerStore.handleSliceSet(cell.col, -1);
		onCancel(e);
	}
	function onCancel(e: PointerEvent) {
		fingers.delete(e.pointerId);
		onLit.delete(e.pointerId);
	}

	// The ratchet row: each finger holds the column it came down on and moves
	// its count one for every RATCHET_PX it travels up or down.
	const RATCHET_PX = 22;
	let ratchetRow = $state<HTMLDivElement>();
	const ratchetFingers = new Map<number, { col: number; y: number; from: number }>();
	function onRatchetDown(e: PointerEvent) {
		const box = ratchetRow?.getBoundingClientRect();
		if (!box || box.width <= 0) return;
		e.preventDefault();
		ratchetRow?.setPointerCapture?.(e.pointerId);
		const col = Math.max(0, Math.min(length - 1, Math.floor(((e.clientX - box.left) / box.width) * length)));
		ratchetFingers.set(e.pointerId, { col, y: e.clientY, from: sequencerStore.sliceRatchets[col] });
	}
	function onRatchetMove(e: PointerEvent) {
		const f = ratchetFingers.get(e.pointerId);
		if (!f) return;
		const by = Math.trunc((f.y - e.clientY) / RATCHET_PX);
		sequencerStore.handleSliceRatchetSet(f.col, f.from + by);
	}
	function onRatchetUp(e: PointerEvent) {
		ratchetFingers.delete(e.pointerId);
	}
</script>

<div class="shuffle p-(--central-inset)" style:--ink={scheme.primary} data-debug="shuffle-view">
	<div class="side">
		<div class="cell">
			<DeviceSlider
				value={(length - MIN_LENGTH) / LENGTHS}
				title="Steps"
				face="knob"
				knobSize="m"
				knobFit
				color={scheme}
				steps={LENGTHS + 1}
				valueText={`${length}`}
				readout={`${length}`}
				onInteraction={(v) => sequencerStore.handleSliceLengthChange(MIN_LENGTH + Math.round(v * LENGTHS))}
			/>
		</div>
		<div class="cell">
			<DeviceSlider
				value={sequencerStore.sliceRate / RATES}
				title="Rate"
				face="knob"
				knobSize="m"
				knobFit
				color={scheme}
				steps={RATES + 1}
				valueText={rateLabel}
				readout={rateLabel}
				onInteraction={(v) => sequencerStore.handleSliceRateChange(Math.round(v * RATES))}
			/>
		</div>
		<div class="cell" class:inert={sequencerStore.sliceTemperatureMissing}>
			<DeviceSlider
				value={temperature}
				title="Temp"
				icon="temperature"
				face="knob"
				knobSize="m"
				knobFit
				color={scheme}
				onInteraction={sequencerStore.handleSliceTemperatureChange}
			/>
		</div>
	</div>
	<div class="seam"><SectionDivider orientation="vertical" /></div>

	{#if sequencerStore.sliceMissing}
		<p class="note">This track's Permute is an older one that cannot shuffle. Delete it and draw here again to load the new one.</p>
	{:else}
		<div class="board">
			<div
				class="ratchets"
				class:inert={sequencerStore.sliceRatchetMissing}
				bind:this={ratchetRow}
				role="application"
				aria-label="Ratchets: {sequencerStore.sliceRatchets.slice(0, length).join(' ')}"
				style:--n={length}
				onpointerdown={onRatchetDown}
				onpointermove={onRatchetMove}
				onpointerup={onRatchetUp}
				onpointercancel={onRatchetUp}
			>
				{#each { length } as _, col (col)}
					{@const n = sequencerStore.sliceRatchets[col]}
					<div class="ratchet" class:on={n > 1} class:now={current === col} class:rest={steps[col] < 0} data-step={col} data-count={n}>
						{#each { length: n } as _, i (i)}<span class="hit"></span>{/each}
					</div>
				{/each}
			</div>
			<div
				class="grid"
				class:off={!sequencerStore.sliceEnabled}
				bind:this={grid}
				role="application"
				aria-label="Slice order: {steps.slice(0, length).map((s) => (s < 0 ? 'off' : s + 1)).join(' ')}"
				style:--n={length}
				onpointerdown={onDown}
				onpointermove={onMove}
				onpointerup={onUp}
				onpointercancel={onCancel}
			>
				{#each { length } as _, r (r)}
					{@const row = length - 1 - r}
					{#each { length } as _, col (col)}
						<div
							class="slot"
							class:beat={Math.floor(col / 4) % 2 === 1}
							class:home={row === col}
							class:on={steps[col] === row}
							class:now={current === col}
							class:sounding={current === col && played === row}
							class:rest={steps[col] < 0}
							data-step={col}
							data-slice={row}
						></div>
					{/each}
				{/each}
			</div>
			<div class="octaves" class:inert={sequencerStore.sliceOctaveMissing}>
				<SequencerPatternGrid
					steps={sequencerStore.sliceOctaves}
					{length}
					currentStep={current}
					playing={sequencerStore.isPlaying}
					variant="pitch"
					showLengthSlider={false}
					showRateSlider={false}
					readonly={sequencerStore.sliceOctaveMissing}
					onStepToggle={sequencerStore.handleSliceOctaveToggle}
				/>
			</div>
		</div>
	{/if}

	<div class="seam"><SectionDivider orientation="vertical" /></div>
	<!-- One-shots are round (.btn-action), their mark over their word; the
	     way back to Permute is the plain door the Permute view has for this one. -->
	<div class="side">
		<div class="act-cell">
			<button type="button" class="act-btn btn-action" disabled={sequencerStore.sliceMissing} use:press={{ onPress: sequencerStore.diceSlices }}>
				<Dices class="act-mark" aria-hidden="true" /><span>Dice</span>
			</button>
		</div>
		<div class="act-cell">
			<button type="button" class="act-btn btn-action" disabled={!sequencerStore.sliceEnabled} use:press={{ onPress: sequencerStore.resetSlices }}>
				<RotateCcw class="act-mark" aria-hidden="true" /><span>Reset</span>
			</button>
		</div>
		<button type="button" class="physical-button door" use:press={{ onPress: () => centralDisplayStore.setView('permute', undefined, null, 'Permute') }}>Permute</button>
	</div>
</div>

<style>
	.note {
		flex: 1 1 0;
		align-self: center;
		max-width: 34ch;
		margin: 0 auto;
		text-align: center;
		font-size: 16px;
	}
	.inert {
		opacity: 0.35;
		pointer-events: none;
	}
	.shuffle {
		display: flex;
		gap: var(--central-gap);
		height: 100%;
		width: 100%;
	}
	.side {
		flex: 0 0 11%;
		min-width: 84px;
		display: flex;
		flex-direction: column;
		gap: var(--central-gap);
	}
	.cell {
		flex: 1 1 0;
		min-height: 0;
	}
	/* Each one-shot is a circle as big as its cell allows. */
	.act-cell {
		flex: 1 1 0;
		min-height: 0;
		container-type: size;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.act-btn {
		width: min(100cqw, 100cqh);
		height: min(100cqw, 100cqh);
		min-width: 44px;
		min-height: 44px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 4px;
		background: var(--surface-well);
		border: 1px solid var(--line-strong);
		color: var(--label);
		font-size: 15px;
		touch-action: manipulation;
	}
	.act-btn:active:not(:disabled) {
		transform: scale(0.96);
	}
	.act-btn:disabled {
		opacity: 0.4;
	}
	.act-btn :global(.act-mark) {
		width: 26px;
		height: 26px;
		stroke-width: 1.5;
	}
	.door {
		flex: 0 0 auto;
		min-height: 56px;
		font-size: 16px;
	}
	.seam {
		flex: 0 0 auto;
		display: flex;
	}
	.board {
		flex: 1 1 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	/* The octave row's look (SequencerPatternGrid): a framed well, hairlines
	   between the steps, an ON step a solid block, the playing step in a
	   thick bright frame. A ratcheted step's block is split into its hits. */
	.ratchets {
		flex: 0 0 18%;
		min-height: 32px;
		display: grid;
		grid-template-columns: repeat(var(--n), minmax(0, 1fr));
		background: var(--surface-well);
		border: 2px solid var(--line);
		border-radius: var(--radius-lg);
		overflow: hidden;
		touch-action: none;
		user-select: none;
		cursor: ns-resize;
	}
	:global([data-grammar='flat']) .ratchets {
		border-color: var(--line-strong);
	}
	.ratchet {
		position: relative;
		min-width: 0;
		display: flex;
		gap: 3px;
		pointer-events: none;
	}
	.ratchet + .ratchet {
		border-left: 1px solid var(--border);
	}
	.hit {
		flex: 1 1 0;
	}
	/* The well shows wide at a ratcheted step's edges and narrow between
	   its hits, so a split block still reads as one step beside its
	   neighbours. */
	.ratchet.on {
		gap: 2px;
		padding: 0 5px;
	}
	.ratchet.on .hit {
		background: var(--ink);
	}
	.ratchet.on.rest .hit {
		background: color-mix(in srgb, var(--ink) 35%, transparent);
	}
	.ratchet.now {
		background: color-mix(in srgb, var(--foreground) 30%, var(--surface-well));
	}
	.ratchet.now.on .hit {
		background: color-mix(in srgb, var(--ink), white 45%);
	}
	.ratchet.now::after {
		content: '';
		position: absolute;
		inset: 0;
		box-shadow: inset 0 0 0 4px var(--foreground);
	}
	.octaves {
		flex: 0 0 18%;
		min-height: 32px;
	}
	/* The grid sits in the same framed well as the two rows around it. */
	.grid {
		flex: 1 1 0;
		min-height: 0;
		padding: 2px;
		background: var(--surface-well);
		border: 2px solid var(--line);
		border-radius: var(--radius-lg);
		display: grid;
		grid-template-columns: repeat(var(--n), minmax(0, 1fr));
		grid-template-rows: repeat(var(--n), minmax(0, 1fr));
		gap: 2px;
		touch-action: none;
		user-select: none;
		cursor: crosshair;
	}
	.slot {
		border-radius: 3px;
		background: color-mix(in srgb, var(--foreground) 6%, transparent);
		pointer-events: none;
	}
	.slot.beat {
		background: color-mix(in srgb, var(--foreground) 11%, transparent);
	}
	/* Where the clip would play on its own. */
	.slot.home {
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 55%, transparent);
	}
	.slot.now {
		background: color-mix(in srgb, var(--foreground) 22%, transparent);
	}
	.slot.on {
		background: var(--ink);
	}
	.grid.off .slot.on {
		background: color-mix(in srgb, var(--ink) 50%, transparent);
	}
	/* A step that is off (ADR-569): its column hatched, so it never reads
	   as a step with nothing drawn yet. */
	.slot.rest {
		background:
			repeating-linear-gradient(
				135deg,
				transparent 0 5px,
				color-mix(in oklab, var(--muted-foreground) 25%, transparent) 5px 6px
			),
			var(--surface-well);
	}
	:global([data-grammar='flat']) .grid {
		border-color: var(--line-strong);
	}
	.slot.sounding {
		background: color-mix(in srgb, var(--ink), white 45%);
		box-shadow: inset 0 0 0 3px var(--foreground);
	}
</style>
