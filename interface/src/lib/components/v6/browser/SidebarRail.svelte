<!--
  The browser's sidebar (ADR-579): Record, then the player's own buttons in
  their order, set up in Settings → Sidebar (ADR-580). Recent is in the open
  browser's bar (ADR-584).

  A folder button answers when the finger lifts: held or slid from, its
  folders slide out beside it, and a lift on one opens it (ADR-585,
  `slideOut.svelte.ts`). The phone has no room beside it, so there it only
  taps. Any other button answers at touch-down. A sidebar too long for the screen scrolls,
  so there it answers on release (the rule the strips' mute follows, ADR-427
  addendum 2). While a button's patch is being picked nothing here plays, and
  the slot at the top is the X alone.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import Lock from '@lucide/svelte/icons/lock';
	import LockOpen from '@lucide/svelte/icons/lock-open';
	import X from '@lucide/svelte/icons/x';
	import { press, type PressOptions } from '$lib/actions';
	import RecordButton from '$lib/components/v6/controls/RecordButton.svelte';
	import { SIDEBAR_COLOR_HEX } from '$lib/config/sidebarColors';
	import { audioPart } from '$lib/services/audioPart.svelte';
	import { browserModeStore } from '$lib/stores/v6/browserModeStore.svelte';
	import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';
	import type { SidebarButton } from '$lib/types/sidebar';
	import { trackInk } from '$lib/utils/formatters/trackFormatters';
	import { paintModeReactive } from '$lib/utils/paintMode.svelte';
	import SidebarButtonIcon from './SidebarButtonIcon.svelte';
	import { SLIDE_GAP, SLIDE_TILE, SlideOut, type SlideChoice } from './slideOut.svelte';

	let {
		expanded,
		openId,
		unavailable,
		onTap,
		foldersIn,
		onFolder,
		onClose,
		onLockToggle
	}: {
		expanded: boolean;
		/** The button whose sounds are on screen: its id. */
		openId: string | null;
		/** Whether a folder button has nothing to open: its folder is not read yet, or not on this Mac. */
		unavailable: (button: SidebarButton) => boolean;
		/** A button tapped to play. */
		onTap: (id: string) => void;
		/** The folders a folder button slides out. */
		foldersIn: (id: string) => Promise<readonly SlideChoice[]>;
		/** One of them chosen. */
		onFolder: (id: string, path: string[]) => void;
		onClose: () => void;
		onLockToggle: () => void;
	} = $props();

	const picking = $derived(browserModeStore.pickingFor !== null);
	const ink = (hex: string) => trackInk(hex, paintModeReactive());

	let rail = $state<HTMLElement | null>(null);
	/** Whether the sidebar is longer than the screen. */
	let scrolls = $state(false);
	const measure = () => {
		if (rail) scrolls = rail.scrollHeight > rail.clientHeight + 2;
	};
	$effect(() => {
		if (!rail) return;
		const ro = new ResizeObserver(measure);
		ro.observe(rail);
		return () => ro.disconnect();
	});
	$effect(() => {
		void [sidebarStore.buttons.length, expanded];
		void tick().then(measure);
	});

	const slide = new SlideOut((id) => foldersIn(id));
	const slideFrom = $derived(sidebarStore.byId(slide.id));
	let phone = $state(false);
	$effect(() => {
		phone = !!rail?.closest('[data-phone-layout]');
	});

	function playPress(button: SidebarButton): PressOptions {
		const { id } = button;
		if (picking) return { disabled: true };
		const touchAction = scrolls ? 'pan-y' : 'none';
		if (phone || button.kind === 'audio') return { onPress: () => onTap(id), fireOn: scrolls ? 'up' : 'down', touchAction };
		return {
			touchAction,
			slop: Infinity,
			// A finger's press is settled by where it lifts; this is the keyboard's.
			onPress: ({ pointerType }) => {
				if (pointerType === 'key') onTap(id);
			},
			onDown: ({ x, event }) => {
				const node = event?.target instanceof Element ? event.target.closest('[data-sidebar-button]') : null;
				if (node) slide.down(id, node.getBoundingClientRect(), x);
			},
			onRelease: ({ reason, event }) => {
				if (reason !== 'up' || !(event instanceof MouseEvent)) return slide.close();
				const chosen = slide.up(event.clientX, event.clientY);
				if (chosen === 'tap') onTap(id);
				else if (chosen) onFolder(id, chosen.path);
			}
		};
	}

	/** The square's name, smaller where its longest word would not fit. */
	const nameSize = (name: string) => Math.max(11, Math.min(17, 150 / Math.max(...name.split(/\s+/).map((w) => w.length))));
</script>

<svelte:window onpointermove={(e) => slide.id && slide.move(e.clientX, e.clientY)} />

<div class="vendor-buttons places-rail" class:expanded role="group" aria-label="Sidebar" bind:this={rail}>
	<!-- The first slot: Record, or while the browser is open its X and Lock. -->
	<div class="record-button-container" class:open={expanded}>
		{#if expanded}
			<!-- The X keeps its own pointer events: a tap on it must never start a take. -->
			<button
				class="close-x"
				onpointerdown={(e) => { e.preventDefault(); e.stopPropagation(); }}
				onpointerup={(e) => { e.preventDefault(); e.stopPropagation(); }}
				onclick={onClose}
				aria-label={picking ? 'Back to the button' : 'Close browser'}
			>
				<X size={32} strokeWidth={2.5} />
			</button>
			{#if !picking}
				<button class="icon-btn lock" class:on={browserModeStore.isLocked} onclick={onLockToggle} aria-label="Lock browser open">
					{#if browserModeStore.isLocked}<Lock size={32} />{:else}<LockOpen size={32} />{/if}
				</button>
			{/if}
		{:else}
			<RecordButton source="input" shape="rect" />
		{/if}
	</div>

	{#each sidebarStore.buttons as button (button.id)}
		<button
			class="selection-button category-button"
			class:audio-button={button.kind === 'audio'}
			class:selected={openId === button.id}
			class:sliding={slide.layout !== null && slide.id === button.id}
			class:unavailable={unavailable(button)}
			class:is-pending={audioPart.pending === button.id}
			style:--category-color={ink(SIDEBAR_COLOR_HEX[button.color])}
			aria-label={button.kind === 'audio' ? `New ${button.name} track` : undefined}
			aria-busy={button.kind === 'audio' ? audioPart.pending === button.id : undefined}
			data-sidebar-button={button.id}
			data-kind={button.kind}
			use:press={playPress(button)}
		>
			{#if button.kind === 'audio'}
				<span class="audio-button-icon" aria-hidden="true"><SidebarButtonIcon {button} /></span>
			{/if}
			<span class="category-name">{button.name}</span>
		</button>
	{/each}
</div>

{#if slide.layout && slideFrom}
	{@const { left, top, columns, fits } = slide.layout}
	<div class="slide-shade" style:left="{left - SLIDE_GAP}px"></div>
	<div
		class="slide-out"
		aria-hidden="true"
		style:left="{left}px"
		style:top="{top}px"
		style:gap="{SLIDE_GAP}px"
		style:grid-template-columns="repeat({Math.min(columns, fits)}, {SLIDE_TILE}px)"
		style:grid-auto-rows="{SLIDE_TILE}px"
		style:--category-color={ink(SIDEBAR_COLOR_HEX[slideFrom.color])}
	>
		{#each slide.choices.slice(0, fits) as choice, i (choice.name)}
			<div class="slide-tile" class:over={slide.over === i} style:font-size="{nameSize(choice.name)}px">
				<span>{choice.name}</span>
			</div>
		{/each}
	</div>
{/if}

<style>
	.vendor-buttons {
		flex-shrink: 0;
		display: flex;
		flex-direction: column;
		height: 100%;
		width: 100%;
		min-height: 0;
		gap: 1px;
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: none;
	}
	.vendor-buttons::-webkit-scrollbar { display: none; }
	/* Open, the sidebar keeps exactly its closed width, so no button moves. */
	.vendor-buttons.expanded { width: var(--sidebar-width, 120px); }

	/* Every slot starts from the touch floor and shares the rest, up to a
	   height past which a short sidebar's buttons would only look stretched.
	   Under the floor the sidebar scrolls. */
	.selection-button,
	.record-button-container {
		flex: 1 1 var(--height-touch, 44px);
		min-height: var(--height-touch, 44px);
		max-height: 100px;
		width: 100%;
	}
	.selection-button {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		/* Live's browser sidebar: a flat row whose color is a swatch on its
		   leading edge. */
		padding: var(--spacing-xs) var(--spacing-sm) var(--spacing-xs) calc(var(--spacing-sm) + 4px);
		border: 0;
		background: var(--card);
		text-align: center;
		line-height: 1.2;
		overflow: hidden;
		cursor: pointer;
	}
	.category-button::before {
		content: '';
		position: absolute;
		left: 0;
		top: 0;
		bottom: 0;
		width: 4px;
		background: var(--category-color, transparent);
		pointer-events: none;
	}
	.category-name {
		max-width: 100%;
		color: var(--label);
		/* 18px on the 120px sidebar; a narrower one scales it down so a
		   short name still fits on one line. */
		font-size: min(var(--text-lg), calc(var(--sidebar-width) * 0.17));
		font-weight: var(--font-weight-medium);
		overflow-wrap: break-word;
		hyphens: auto;
		pointer-events: none;
	}
	.selection-button:hover { background: var(--popover); }
	.selection-button.selected { background: var(--flat-selection); }
	.selection-button.selected .category-name,
	.selection-button.selected .audio-button-icon { color: var(--flat-selection-fg); }
	.selection-button.unavailable:not(.selected) .category-name { color: var(--flat-disabled-fg); }
	.audio-button {
		flex-direction: column;
		gap: 0.125rem;
	}
	.audio-button-icon {
		color: var(--category-color);
		pointer-events: none;
	}
	.audio-button-icon :global(svg) {
		display: block;
		width: 1.5rem;
		height: 1.5rem;
	}
	.is-pending { opacity: 0.5; }

	/* ── The slide-out (ADR-585) ── */
	.selection-button.sliding { background: var(--category-color); }
	.selection-button.sliding .category-name { color: var(--flat-clip-text); }
	/* Over the open browser and the status strip; the finger is the button's. */
	.slide-shade,
	.slide-out {
		position: fixed;
		z-index: 1100;
		pointer-events: none;
	}
	.slide-shade {
		inset: 0;
		background: rgb(0 0 0 / 0.6);
	}
	.slide-out { display: grid; }
	.slide-tile {
		display: grid;
		place-items: center;
		padding: 6px;
		border: 2px solid var(--category-color);
		border-radius: 2px;
		background: color-mix(in oklab, var(--category-color) 14%, var(--surface-well));
		color: var(--foreground);
		font-weight: var(--font-weight-medium);
		line-height: 1.15;
		text-align: center;
		overflow: hidden;
	}
	.slide-tile span {
		max-width: 100%;
		overflow-wrap: anywhere;
	}
	.slide-tile.over {
		background: var(--category-color);
		color: var(--flat-clip-text);
	}

	/* ── The first slot ── */
	.record-button-container {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--spacing-sm);
	}
	/* Open, it is the X and the Lock side by side, level with the header's
	   controls, and it stays at the top of a sidebar that scrolls. */
	.record-button-container.open {
		position: sticky;
		top: 0;
		z-index: 3;
		align-items: flex-start;
		padding-top: var(--spacing-md);
		background: var(--browser-bg-primary, #16181d);
	}
	.close-x,
	.icon-btn {
		flex: 1 1 0;
		min-width: 0;
		height: var(--height-comfortable);
		display: grid;
		place-items: center;
		padding: 0;
		border: 1px solid var(--line-strong);
		border-radius: 2px;
		background: var(--surface-well);
		color: var(--foreground);
		cursor: pointer;
	}
	.close-x {
		color: var(--act-rec);
		transition: transform 0.1s;
	}
	.close-x:active { transform: scale(0.9); }
	.icon-btn:active { transform: scale(0.94); }
	.icon-btn.lock.on {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--flat-clip-text);
	}

	/* The phone (ADR-503) has Rec in its tab bar, so the closed sidebar draws
	   none of its own, and its buttons are separate tiles. */
	:global([data-phone-layout]) .vendor-buttons:not(.expanded) {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		grid-auto-rows: minmax(var(--height-touch, 44px), 1fr);
		gap: var(--spacing-sm);
	}
	:global([data-phone-layout]) .vendor-buttons:not(.expanded) .record-button-container { display: none; }
	:global([data-phone-layout]) .vendor-buttons:not(.expanded) .selection-button {
		max-height: none;
		border: 1px solid var(--line-strong);
		border-radius: 2px;
	}
	/* On its side: 393 points of height. Closed, a grid four across; open, one
	   slim column with a short first row. */
	@media (orientation: landscape) {
		:global([data-phone-layout]) .vendor-buttons:not(.expanded) { grid-template-columns: repeat(4, minmax(0, 1fr)); }
		:global([data-phone-layout]) .category-name { font-size: var(--text-base); }
		:global([data-phone-layout]) .vendor-buttons.expanded { width: 96px; }
		:global([data-phone-layout]) .vendor-buttons.expanded .selection-button { flex: 0 0 var(--height-touch, 44px); }
		:global([data-phone-layout]) .record-button-container.open {
			flex: 0 0 var(--height-touch, 44px);
			padding-top: 0;
			align-items: stretch;
			gap: var(--spacing-xs);
		}
		:global([data-phone-layout]) .record-button-container.open button { height: 100%; }
		:global([data-phone-layout]) .record-button-container.open :global(svg) {
			width: 22px;
			height: 22px;
		}
	}
</style>
