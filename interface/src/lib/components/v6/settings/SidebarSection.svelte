<!--
  Settings → Sidebar (ADR-580): the browser's sidebar buttons in their order,
  a + under them, and beside them the page of the one chosen (`SidebarSetup`).
  A tap on a row shows its page, a drag moves it, and the arrow keys move a
  focused one. A narrow window shows the list or the page, with a way back.
-->
<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import Plus from '@lucide/svelte/icons/plus';
	import { drag } from '$lib/actions';
	import { SIDEBAR_COLOR_HEX } from '$lib/config/sidebarColors';
	import { getPlacesIndex, type PlaceInfo } from '$lib/services/adapters';
	import { PLACES_CHANGED_EVENT, type PlacesSource } from '$lib/services/placesLive';
	import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';
	import type { SidebarButton } from '$lib/types/sidebar';
	import { trackInk } from '$lib/utils/formatters/trackFormatters';
	import { logger } from '$lib/utils/logger';
	import { paintModeReactive } from '$lib/utils/paintMode.svelte';
	import SidebarButtonIcon from '../browser/SidebarButtonIcon.svelte';
	import { SidebarDrag } from './sidebarDrag';
	import SidebarSetup from './SidebarSetup.svelte';
	import { ADD, sidebarSetup } from './sidebarActions.svelte';

	let {
		sources,
		sourcesFailed
	}: {
		/** The folders Live lists; null until the Mac has answered. */
		sources: PlacesSource[] | null;
		sourcesFailed: boolean;
	} = $props();

	const button = $derived(sidebarStore.byId(sidebarSetup.at));
	const adding = $derived(sidebarSetup.at === ADD);
	const ink = (hex: string) => trackInk(hex, paintModeReactive());

	// ── Which folders the Mac has read ──
	let places = $state.raw<ReadonlyMap<string, PlaceInfo>>(new Map());
	async function readPlaces() {
		try {
			places = new Map((await getPlacesIndex()).places.map((p) => [p.key, p]));
		} catch (err) {
			logger.warn('Settings: no Places catalog', { component: 'SidebarSection', err: String(err) });
		}
	}
	onMount(() => {
		void sidebarStore.refresh();
		void readPlaces();
		window.addEventListener(PLACES_CHANGED_EVENT, readPlaces);
		return () => window.removeEventListener(PLACES_CHANGED_EVENT, readPlaces);
	});
	onDestroy(() => sidebarSetup.show(null));
	const unavailable = (b: SidebarButton) => b.kind === 'folder' && places.size > 0 && !places.has(b.place);

	// ── The list ──
	let list = $state<HTMLElement | null>(null);
	/** Whether the list is longer than its room, so a finger on it scrolls. */
	let scrolls = $state(false);
	const measure = () => {
		if (list) scrolls = list.scrollHeight > list.clientHeight + 2;
	};
	$effect(() => {
		if (!list) return;
		const ro = new ResizeObserver(measure);
		ro.observe(list);
		return () => ro.disconnect();
	});
	$effect(() => {
		void sidebarStore.buttons.length;
		void tick().then(measure);
	});

	const dragging = new SidebarDrag({
		rail: () => list,
		scrolls: () => scrolls,
		tap: (id) => sidebarSetup.show(id),
		drop: (id, before) => sidebarSetup.move(id, before)
	});
	const rowOf = (id: string) => list?.querySelector<HTMLElement>(`[data-sidebar-button="${id}"]`);

	// The button being set up stays in view, one just added at the end included.
	$effect(() => {
		const id = button?.id;
		if (id) void tick().then(() => rowOf(id)?.scrollIntoView?.({ block: 'nearest' }));
	});

	// A page always opens at its top.
	let page = $state<HTMLElement | null>(null);
	$effect(() => {
		void sidebarSetup.at;
		page?.scrollTo?.({ top: 0 });
	});

	async function onRowKey(e: KeyboardEvent, id: string) {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			sidebarSetup.show(id);
		} else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
			e.preventDefault();
			sidebarSetup.step(id, e.key === 'ArrowUp' ? -1 : 1);
			// Its place in the page changed, which takes the focus off it.
			await tick();
			rowOf(id)?.focus();
		}
	}
</script>

<div class="sidebar-section" data-showing={button ? button.kind : adding ? 'add' : 'list'}>
	<div class="buttons">
		<div class="rows" role="group" aria-label="Sidebar buttons" bind:this={list}>
			{#each sidebarStore.buttons as b (b.id)}
				<button
					class="row"
					class:selected={b === button}
					class:unavailable={unavailable(b)}
					style:--k={ink(SIDEBAR_COLOR_HEX[b.color])}
					aria-pressed={b === button}
					data-sidebar-button={b.id}
					onkeydown={(e) => onRowKey(e, b.id)}
					use:drag={dragging.options(b.id)}
				>
					{#if b.kind === 'audio'}<span class="icon" aria-hidden="true"><SidebarButtonIcon button={b} /></span>{/if}
					<span class="name">{b.name}</span>
					<!-- The one part of a long list's row that does not scroll it. -->
					<span class="grip" style="touch-action: none" data-sidebar-grip aria-hidden="true"></span>
				</button>
			{/each}
		</div>
		<button class="add" class:selected={adding} aria-pressed={adding} onclick={() => sidebarSetup.show(ADD)}>
			<Plus size={22} strokeWidth={1.75} aria-hidden="true" />
			Add button
		</button>
	</div>

	<div class="page" bind:this={page}>
		{#if button || adding}
			<button class="set-btn set-btn-quiet back" onclick={() => sidebarSetup.show(null)}>
				<ChevronLeft class="set-btn-icon" aria-hidden="true" />
				All buttons
			</button>
			<SidebarSetup {button} place={button?.kind === 'folder' ? places.get(button.place) : undefined} {sources} {sourcesFailed} />
		{:else}
			<p class="set-lead hint">Tap a button to change it, drag it to move it, or add another.</p>
		{/if}
	</div>

	<div class="note" role="status">
		<span>{sidebarSetup.note || 'Changes are saved as you make them.'}</span>
		{#if sidebarSetup.removed}
			<button class="set-btn" onclick={() => sidebarSetup.undo()}>Undo</button>
		{/if}
	</div>
</div>

<style>
	.sidebar-section {
		display: grid;
		grid-template-columns: 14rem minmax(0, 1fr);
		grid-template-rows: minmax(0, 1fr) auto;
		height: 100%;
	}
	.buttons {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-sm);
		min-height: 0;
		padding: var(--spacing-lg);
		border-right: 1px solid var(--line-strong);
	}
	.rows {
		flex: 0 1 auto;
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: none;
	}
	.rows::-webkit-scrollbar { display: none; }
	.row {
		position: relative;
		flex: 0 0 52px;
		display: flex;
		align-items: center;
		gap: var(--spacing-sm);
		padding: 0 44px 0 calc(var(--spacing-md) + 4px);
		border: 0;
		background: var(--card);
		color: var(--foreground);
		font-size: 1rem;
		text-align: left;
		cursor: grab;
	}
	.row::before {
		content: '';
		position: absolute;
		inset-block: 0;
		left: 0;
		width: 4px;
		background: var(--k);
	}
	.row.unavailable { color: var(--flat-disabled-fg); }
	.row.selected {
		background: var(--flat-selection);
		color: var(--flat-selection-fg);
	}
	.row:global(.is-dragged) {
		z-index: 2;
		background: var(--popover);
		color: var(--foreground);
		box-shadow: inset 0 0 0 2px var(--k);
		cursor: grabbing;
	}
	.name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.icon :global(svg) {
		display: block;
		width: 1.25rem;
		height: 1.25rem;
	}
	.grip {
		position: absolute;
		inset-block: 0;
		right: 0;
		width: 44px;
	}
	.grip::after {
		content: '';
		position: absolute;
		right: 16px;
		top: 50%;
		width: 12px;
		height: 14px;
		margin-top: -7px;
		background: repeating-linear-gradient(currentColor 0 2px, transparent 2px 6px);
		opacity: 0.6;
	}
	.add {
		flex: 0 0 52px;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--spacing-sm);
		border: 1px dashed var(--line-strong);
		border-radius: 2px;
		background: none;
		color: var(--foreground);
		font-size: 1rem;
		cursor: pointer;
	}
	.add.selected {
		border-style: solid;
		background: var(--flat-selection);
		color: var(--flat-selection-fg);
	}
	.row:focus-visible,
	.add:focus-visible {
		outline: 2px solid var(--ring);
		outline-offset: -2px;
	}

	.page {
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: var(--spacing-xl);
	}
	.back { display: none; }

	.note {
		grid-column: 1 / -1;
		display: flex;
		align-items: center;
		gap: var(--spacing-md);
		min-height: 56px;
		padding: var(--spacing-xs) var(--spacing-xl);
		border-top: 1px solid var(--line-strong);
		font-size: 0.9375rem;
		color: var(--label);
	}

	@media (max-width: 759.98px) {
		.sidebar-section { grid-template-columns: minmax(0, 1fr); }
		.buttons { border-right: 0; }
		.sidebar-section:not([data-showing='list']) .buttons,
		.sidebar-section[data-showing='list'] .page { display: none; }
		.page { padding: var(--spacing-sm) var(--spacing-lg) var(--spacing-xl); }
		.back {
			display: inline-flex;
			margin: 0 0 var(--spacing-sm) calc(-1 * var(--spacing-md));
			padding: 0 var(--spacing-md) 0 var(--spacing-xs);
			gap: 0;
		}
	}
</style>
