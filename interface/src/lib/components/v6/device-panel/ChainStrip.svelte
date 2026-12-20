<script lang="ts">
	/**
	 * The chain strip over the effect rows (ADR-574): every device on the
	 * chain, a slim chip each, in Live's order. A tap opens the device's
	 * view; the one whose view is up is lit. A drag along the strip moves
	 * the device: the chip rides the finger, the others make room, and a
	 * drop moves it in Live through the chain overview's queue
	 * (`ChainReorder`). The instrument stays put, and nothing crosses it.
	 * An effect on its way into Live is dashed and inert until it lands.
	 * A palette chip carried up onto the strip (`stripDrop`) is marked by a
	 * bar where it would go.
	 *
	 * The finger never touches reactive state: the chip's own transform is
	 * written per frame, and only the landing place (`drag.to`) is state.
	 */
	import type { StripChip } from './chainStrip';
	import { stripDropIndex } from './chainStrip';
	import type { DeviceRecord } from '$lib/stores/v3/normalized.svelte';
	import { arrange, moved } from '$lib/utils/chainDrop';
	import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
	import { familyInkHex } from '$lib/services/effectPalette';
	import { drag as dragAction, type DragInfo, type DragEndInfo } from '$lib/actions/drag';
	import { flip } from 'svelte/animate';
	import EffectGlyph from './chain/EffectGlyph.svelte';
	import { effectGlyph } from './chain/effectGlyphs';
	import { stripDrop, dropSlot } from './stripDrop.svelte';
	import { deviceIndexOf } from './chain/chainCells';

	type Chip = StripChip<DeviceRecord> & { landing?: boolean };

	interface Props {
		chips: Chip[];
		/** The device whose view is up. */
		shownPath: string | null;
		onOpen: (chip: Chip) => void;
		/** A drop: the order to hold, as keys and sigs, landing chips left out. */
		onReorder: (order: { key: string; sig: string }[]) => void;
		/** Out: where the strip's empty space starts, from its left edge. */
		chipsEnd?: number;
	}
	let { chips, shownPath, onOpen, onReorder, chipsEnd = $bindable(0) }: Props = $props();

	const isOn = (device: DeviceRecord) => (selectedTrackStore.paramValueArmed(selectedTrackStore.paramPath(device, 0)) ?? 1) > 0;

	const live = $derived(chips.filter((c) => !c.landing));
	const landing = $derived(chips.filter((c) => c.landing));

	type Lift = {
		key: string;
		from: number;
		to: number;
		base: { key: string; sig: string }[];
		instrument: number | null;
		centres: number[];
		lefts: number[];
		widths: number[];
		gap: number;
	};
	let lift = $state<Lift | null>(null);
	const els = new Map<string, HTMLElement>();
	function track(node: HTMLElement, key: string) {
		els.set(key, node);
		return {
			update(next: string) {
				els.delete(key);
				key = next;
				els.set(key, node);
			},
			destroy() {
				if (els.get(key) === node) els.delete(key);
			}
		};
	}

	/** The order drawn: as given (landing chips where they will stand), or the drag's preview with them after. */
	const shown = $derived.by(() => {
		const preview = lift && arrange(live, moved(lift.base, lift.from, lift.to));
		return preview ? [...preview, ...landing] : chips;
	});

	function start(chip: Chip) {
		if (chip.instrument || chip.landing) return;
		const from = live.findIndex((c) => c.key === chip.key);
		if (from < 0) return;
		const boxes = live.map((c) => els.get(c.key)?.getBoundingClientRect());
		if (boxes.some((b) => !b)) return;
		const rects = boxes as DOMRect[];
		const container = els.get(chip.key)?.parentElement;
		const gap = container ? parseFloat(getComputedStyle(container).columnGap) || 0 : 0;
		const instrument = live.findIndex((c) => c.instrument);
		lift = {
			key: chip.key,
			from,
			to: from,
			base: live.map(({ key, sig }) => ({ key, sig })),
			instrument: instrument < 0 ? null : instrument,
			centres: rects.map((r) => r.left + r.width / 2),
			lefts: rects.map((r) => r.left),
			widths: rects.map((r) => r.width),
			gap
		};
	}

	/** The dragged chip's slot's left edge, in the previewed order. */
	function slotLeft(l: Lift, to: number): number {
		const order = moved(
			l.base.map((_, i) => i),
			l.from,
			to
		);
		let x = l.lefts[0];
		for (const i of order) {
			if (i === l.from) return x;
			x += l.widths[i] + l.gap;
		}
		return x;
	}

	function move(info: DragInfo) {
		const l = lift;
		if (!l) return;
		const x = l.centres[l.from] + info.dx;
		const to = stripDropIndex(l.centres, l.from, x, l.instrument) ?? l.from;
		if (to !== l.to) l.to = to;
		const el = els.get(l.key);
		if (el) el.style.transform = `translateX(${l.lefts[l.from] + info.dx - slotLeft(l, to)}px)`;
	}

	function end(info: DragEndInfo) {
		const l = lift;
		if (!l) return;
		const el = els.get(l.key);
		if (el) el.style.transform = '';
		lift = null;
		if (info.reason === 'up' && l.to !== l.from) onReorder(moved(l.base, l.from, l.to));
	}

	/** The others slide into their new places; the dragged one rides the finger. */
	function slide(node: Element, fromTo: { from: DOMRect; to: DOMRect }) {
		if ((node as HTMLElement).dataset.dragging === 'true') return { duration: 0 };
		return flip(node, fromTo, { duration: 140 });
	}

	/** A carried palette chip's place: the slot among the live chips, and Live's index there. */
	function dropTarget(x: number, midi: boolean) {
		const rects = live.map((c) => els.get(c.key)?.getBoundingClientRect());
		if (rects.some((r) => !r)) return null;
		const centres = (rects as DOMRect[]).map((r) => r.left + r.width / 2);
		const instrument = live.findIndex((c) => c.instrument);
		const slot = dropSlot(centres, x, instrument < 0 ? null : instrument, midi);
		return { slot, liveIndex: slot < live.length ? deviceIndexOf(live[slot].path) : null, rects: rects as DOMRect[] };
	}
	$effect(() => {
		if (stripEl) return stripDrop.register(stripEl, (x, midi) => dropTarget(x, midi));
	});
	/** The bar's x within the strip while a palette chip is carried over it. */
	const markerX = $derived.by(() => {
		const h = stripDrop.hover;
		if (!h || !stripEl) return null;
		const t = dropTarget(h.x, h.midi);
		if (!t) return null;
		const origin = stripEl.getBoundingClientRect().left;
		if (!t.rects.length) return 0;
		return t.slot < t.rects.length ? t.rects[t.slot].left - origin - 4 : t.rects[t.rects.length - 1].right - origin + 4;
	});

	let stripEl = $state<HTMLElement | null>(null);
	let chipsEl = $state<HTMLElement | null>(null);
	$effect(() => {
		const strip = stripEl;
		const row = chipsEl;
		if (!strip || !row) return;
		const measure = () => {
			chipsEnd = row.childElementCount ? row.offsetLeft + row.offsetWidth + 8 : 0;
		};
		measure();
		// A frame later: the + this sizes is laid out beside the strip.
		let frame = 0;
		const observer = new ResizeObserver(() => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(measure);
		});
		observer.observe(row);
		observer.observe(strip);
		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
		};
	});
</script>

<div class="chain-strip" bind:this={stripEl} role="group" aria-label="The chain" data-debug="chain-strip">
	<div class="chips" bind:this={chipsEl}>
		{#each shown as chip (chip.key)}
			{@const glyph = chip.instrument ? null : effectGlyph(chip.type ?? chip.device.name)}
			{@const dragging = lift?.key === chip.key}
			<button
				type="button"
				class="chip"
				class:instrument={chip.instrument}
				class:shown={chip.device.devicePath === shownPath}
				class:landing={chip.landing}
				class:off={!chip.landing && !chip.instrument && !isOn(chip.device)}
				class:dragging
				data-dragging={dragging}
				style:--chip-ink={familyInkHex(chip.family) ?? 'var(--fg-tertiary)'}
				aria-label="Open {chip.device.name}"
				data-device-path={chip.device.devicePath}
				data-chip-key={chip.key}
				use:track={chip.key}
				use:dragAction={{
					commit: 'x',
					touchAction: 'none',
					disabled: chip.landing,
					onTap: () => onOpen(chip),
					onStart: () => start(chip),
					onMove: move,
					onEnd: end
				}}
				animate:slide
			>
				{#if glyph}<span class="glyph"><EffectGlyph strokes={glyph} /></span>{/if}
				<span class="name">{chip.label}</span>
			</button>
		{/each}
	</div>
	{#if markerX !== null}<div class="drop-bar" style:left="{markerX}px" aria-hidden="true"></div>{/if}
</div>

<style>
	.chain-strip {
		position: relative;
		min-width: 0;
		min-height: 0;
		display: flex;
	}
	/* Where a carried palette chip would go. */
	.drop-bar {
		position: absolute;
		top: -2px;
		bottom: -2px;
		width: 3px;
		margin-left: -1.5px;
		border-radius: 2px;
		background: var(--on-bg);
		pointer-events: none;
		z-index: 3;
	}
	.chips {
		flex: 0 1 auto;
		min-width: 0;
		display: flex;
		gap: 8px;
	}
	.chip {
		flex: 0 1 auto;
		min-width: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		padding: 0 14px;
		border: 1px solid var(--cell-line, var(--line));
		border-radius: var(--cell-radius, 2px);
		background: var(--piece-fill, var(--card));
		color: var(--label, var(--foreground));
		font: inherit;
		cursor: grab;
		overflow: hidden;
		-webkit-tap-highlight-color: transparent;
	}
	/* The instrument is the chain's anchor: it stays put, a quieter fill. */
	.chip.instrument {
		background: var(--secondary);
		cursor: pointer;
	}
	.glyph {
		flex: none;
		width: 18px;
		height: 18px;
		color: color-mix(in srgb, var(--chip-ink) 78%, var(--foreground));
	}
	.glyph :global(svg) {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	.name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.75rem;
		font-weight: 600;
	}
	.chip.off,
	.chip.landing {
		color: var(--muted-foreground);
	}
	.chip.off .glyph {
		color: var(--muted-foreground);
	}
	.chip.landing {
		border-style: dashed;
	}
	/* The chosen one of a set is a solid block (ADR-544). */
	.chip:active,
	.chip.shown {
		border-color: var(--on-bg);
		background: var(--on-bg);
		color: var(--on-fg);
	}
	.chip:active .glyph,
	.chip.shown .glyph {
		color: var(--on-fg);
	}
	/* Lifted: over its neighbours, raised a little. */
	.chip.dragging {
		position: relative;
		z-index: 2;
		cursor: grabbing;
		box-shadow: 0 4px 12px rgb(0 0 0 / 0.35);
	}
</style>
