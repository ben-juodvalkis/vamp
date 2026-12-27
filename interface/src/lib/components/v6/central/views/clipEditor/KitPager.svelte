<script lang="ts">
	/**
	 * The page buttons of a Drum Rack's rows (ADR-587) or a key's (ADR-588),
	 * over the velocity boxes: up for the higher ones, down for the lower,
	 * what is on screen said under them. A dot on a button says the clip has notes that
	 * way, off the page.
	 */
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { press } from '$lib/actions/press';

	interface Props {
		/** The rows on screen, counted from 1. */
		first: number;
		last: number;
		count: number;
		/** Said in place of the count: the notes on screen, "C3–D5". */
		range?: string;
		/** What the rows are, for assistive tech. */
		rowName?: string;
		notesAbove: boolean;
		notesBelow: boolean;
		/** One row is soloed: there is no page to turn. */
		disabled?: boolean;
		onStep: (dir: 1 | -1) => void;
	}

	let { first, last, count, range, rowName = 'pads', notesAbove, notesBelow, disabled = false, onStep }: Props = $props();

	let upOff = $derived(disabled || last >= count);
	let downOff = $derived(disabled || first <= 1);
</script>

<div class="kit-pager">
	<button
		class="physical-button btn-action page-btn"
		disabled={upOff}
		use:press={{ onPress: () => onStep(1), disabled: upOff }}
		aria-label="Higher {rowName}"
		data-kit-page="up"
	>
		<ChevronUp class="h-5 w-5" />
		{#if notesAbove}<span class="more"></span>{/if}
	</button>
	<button
		class="physical-button btn-action page-btn"
		disabled={downOff}
		use:press={{ onPress: () => onStep(-1), disabled: downOff }}
		aria-label="Lower {rowName}"
		data-kit-page="down"
	>
		<ChevronDown class="h-5 w-5" />
		{#if notesBelow}<span class="more"></span>{/if}
	</button>
	<span class="range num">{range ?? `${first}–${last} of ${count}`}</span>
</div>

<style>
	.kit-pager {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		grid-template-rows: minmax(0, 1fr) auto;
		gap: var(--spacing-xs);
		height: 100%;
	}
	.page-btn {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: 0;
		padding: 0;
	}
	/* The boxes' own field: app.css's button is the well it sits on here. */
	.kit-pager .page-btn {
		background: var(--secondary);
	}
	.kit-pager .page-btn:disabled {
		background: transparent;
		color: var(--flat-disabled-fg);
		cursor: default;
	}
	.more {
		position: absolute;
		top: 7px;
		right: 11px;
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--amount);
	}
	.range {
		grid-column: 1 / -1;
		text-align: center;
		font-size: 0.6875rem;
		line-height: 1.2;
		color: var(--label);
	}
</style>
