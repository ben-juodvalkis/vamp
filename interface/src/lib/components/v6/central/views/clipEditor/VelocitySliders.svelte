<script lang="ts">
	/**
	 * The note editor's velocity column (ADR-561): two spring-loaded boxes
	 * down the roll's right edge, Even over Level, each a drag from wherever the finger
	 * lands, back to the middle when it lifts.
	 *  - Even: up draws every velocity toward their average (the top of a
	 *    full sweep is every note at it), down pushes them apart. On a Drum
	 *    Rack the average is each pad's own (each pitch's), anywhere else
	 *    every shown note's.
	 *  - Level: up louder, down softer, every note by the same steps.
	 * They act on the notes the roll shows: the soloed row's, or with none
	 * soloed the whole clip's, as Quantize does. The notes move under the
	 * finger (optimistic) and reach Live once, on release.
	 *
	 * A ridden box (ADR-544): its name at rest, the amount only while a
	 * finger moves it.
	 */

	import { sendModifyNotes, type RichNote } from '$lib/services/clipRichNotesService';
	import { focusedNotesStore } from '$lib/stores/v6/focusedNotesStore.svelte';
	import { createGestures } from './gestures';
	import { evenedVelocities, leveledVelocities, type VelocityMember } from './velocityShape';

	interface Props {
		/** The notes the roll shows: what the sliders reshape. */
		notes: RichNote[];
		clipPath: string | null;
		/** What they act on, said at the column's foot ("All", a row's name). */
		scopeLabel: string;
		/** A Drum Rack's clip: Even works each pitch toward its own average. */
		perPitch?: boolean;
		/** How many times the finger travel a change takes: above 1, a drag
		 *  moves the notes slower (the clip view's half-height boxes). */
		dragScale?: number;
	}

	let { notes, clipPath, scopeLabel, perPitch = false, dragScale = 1 }: Props = $props();

	const beginGesture = createGestures();

	// A full Even sweep is this far; Level moves a step every 2px.
	const EVEN_DRAG_PX = 200;
	const LEVEL_PX_PER_STEP = 2;
	const LEVEL_MAX_STEPS = 126;

	type Kind = 'even' | 'level';
	let active = $state<{
		kind: Kind;
		pointerId: number;
		y: number;
		/** -1..1, the drawn position about the middle. */
		pos: number;
		amount: number;
		members: VelocityMember[];
	} | null>(null);

	let enabled = $derived(clipPath !== null && notes.some((n) => n.noteId >= 0));

	function start(event: PointerEvent, kind: Kind) {
		if (!enabled || active !== null) return;
		event.preventDefault();
		active = {
			kind,
			pointerId: event.pointerId,
			y: event.clientY,
			pos: 0,
			amount: 0,
			members: notes.filter((n) => n.noteId >= 0).map((n) => ({ noteId: n.noteId, pitch: n.pitch, velocity: n.velocity }))
		};
		beginGesture(move, end);
	}

	function shaped(kind: Kind, members: VelocityMember[], amount: number): VelocityMember[] {
		return kind === 'even' ? evenedVelocities(members, amount, perPitch) : leveledVelocities(members, amount);
	}

	function move(event: PointerEvent) {
		const a = active;
		if (a === null || event.pointerId !== a.pointerId) return;
		const dy = (a.y - event.clientY) / dragScale; // up is positive
		if (a.kind === 'even') {
			a.amount = Math.max(-1, Math.min(1, dy / EVEN_DRAG_PX));
			a.pos = a.amount;
		} else {
			const steps = Math.round(dy / LEVEL_PX_PER_STEP);
			a.amount = Math.max(-LEVEL_MAX_STEPS, Math.min(LEVEL_MAX_STEPS, steps));
			a.pos = a.amount / LEVEL_MAX_STEPS;
		}
		for (const m of shaped(a.kind, a.members, a.amount)) {
			focusedNotesStore.optimisticModify(m.noteId, { velocity: m.velocity });
		}
	}

	function end(event: PointerEvent): false | void {
		const a = active;
		if (a !== null && event.pointerId !== a.pointerId) return false;
		active = null;
		if (a === null || clipPath === null) return;
		const specs = [];
		for (const m of a.members) {
			const n = focusedNotesStore.get(m.noteId);
			if (!n || n.velocity === m.velocity) continue;
			specs.push({
				noteId: n.noteId,
				pitch: n.pitch,
				startBeats: n.startBeats,
				durationBeats: n.durationBeats,
				velocity: n.velocity,
				mute: n.mute
			});
		}
		if (specs.length > 0) sendModifyNotes(clipPath, specs);
	}

	function readout(kind: Kind): string | null {
		const a = active;
		if (a === null || a.kind !== kind) return null;
		if (kind === 'even') {
			const pct = Math.round(Math.abs(a.amount) * 100);
			return a.amount >= 0 ? `${pct}%` : `−${pct}%`;
		}
		return a.amount > 0 ? `+${a.amount}` : a.amount < 0 ? `−${-a.amount}` : '0';
	}
</script>

{#snippet box(kind: Kind, name: string, title: string)}
	{@const live = active?.kind === kind}
	{@const pos = live ? active!.pos : 0}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="vel-box"
		class:live
		class:disabled={!enabled}
		data-velocity-slider={kind}
		{title}
		onpointerdown={(e) => start(e, kind)}
	>
		<span class="vel-name">{name}</span>
		<div class="vel-mid"></div>
		<div
			class="vel-fill"
			style="top: {pos > 0 ? 50 - pos * 50 : 50}%; height: {Math.abs(pos) * 50}%;"
		></div>
		{#if live}
			<div class="vel-handle" style="top: {50 - pos * 50}%;"></div>
			<span class="vel-value num">{readout(kind)}</span>
		{/if}
	</div>
{/snippet}

<div class="vel-col">
	<div class="vel-boxes">
		{@render box('even', 'Even', perPitch ? 'Even: up draws each pad\'s velocities toward that pad\'s average, down spreads them' : 'Even: up draws the velocities toward their average, down spreads them')}
		{@render box('level', 'Level', 'Level: up louder, down softer, every note alike')}
	</div>
	<span class="vel-scope" title="What the velocity sliders act on">{scopeLabel}</span>
</div>

<style>
	.vel-col {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-xs);
		height: 100%;
		min-height: 0;
	}
	.vel-boxes {
		flex: 1 1 0;
		display: grid;
		/* Even over Level, each the column's whole width. */
		grid-template-rows: repeat(2, minmax(0, 1fr));
		gap: var(--spacing-xs);
		min-height: 0;
	}
	.vel-box {
		position: relative;
		background: var(--secondary);
		overflow: hidden;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
		cursor: ns-resize;
	}
	.vel-box.disabled {
		cursor: default;
	}
	.vel-name {
		position: absolute;
		top: 8px;
		left: 0;
		right: 0;
		text-align: center;
		font-size: 0.8125rem;
		font-weight: var(--font-weight-medium);
		color: var(--label);
		pointer-events: none;
	}
	.vel-box.disabled .vel-name {
		color: var(--flat-disabled-fg, var(--label));
	}
	/* The rest position: the middle, where a box springs back to. */
	.vel-mid {
		position: absolute;
		left: 6px;
		right: 6px;
		top: 50%;
		height: 1px;
		background: var(--line-strong);
		pointer-events: none;
	}
	.vel-fill {
		position: absolute;
		left: 0;
		right: 0;
		background: color-mix(in oklab, var(--amount) 35%, transparent);
		pointer-events: none;
	}
	.vel-handle {
		position: absolute;
		left: 0;
		right: 0;
		height: 2px;
		margin-top: -1px;
		background: var(--amount);
		pointer-events: none;
	}
	.vel-value {
		position: absolute;
		bottom: 8px;
		left: 0;
		right: 0;
		text-align: center;
		font-size: 0.8125rem;
		color: var(--value);
		pointer-events: none;
	}
	.vel-scope {
		flex: 0 0 auto;
		text-align: center;
		font-size: 0.6875rem;
		color: var(--label);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
