<!--
  The browser's sidebar (ADR-579): Record, Recent, then the player's own
  buttons in their order, then + for setting them up.

  Playing, a button answers at touch-down. A sidebar too long for the screen
  scrolls, so there it answers on release (the rule the strips' mute follows,
  ADR-427 addendum 2).

  In setup the same buttons are what is being set up: a tap shows a button's
  page beside the sidebar, a drag moves it (`SidebarDrag`), and the arrow keys
  move a focused one. The slot at the top is the X alone.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import Guitar from '@lucide/svelte/icons/guitar';
	import Lock from '@lucide/svelte/icons/lock';
	import LockOpen from '@lucide/svelte/icons/lock-open';
	import Mic from '@lucide/svelte/icons/mic';
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import { drag, press, type PressOptions } from '$lib/actions';
	import RecordButton from '$lib/components/v6/controls/RecordButton.svelte';
	import { SIDEBAR_COLOR_HEX } from '$lib/config/sidebarColors';
	import { audioPart } from '$lib/services/audioPart.svelte';
	import { browserModeStore } from '$lib/stores/v6/browserModeStore.svelte';
	import { recentInstrumentsStore } from '$lib/stores/v6/recentInstrumentsStore.svelte';
	import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';
	import type { SidebarButton } from '$lib/types/sidebar';
	import { trackInk } from '$lib/utils/formatters/trackFormatters';
	import { paintModeReactive } from '$lib/utils/paintMode.svelte';
	import IconNodeGlyph from '../tracks/TrackStrip/components/IconNodeGlyph.svelte';
	import { UPRIGHT_BASS } from '../tracks/TrackStrip/components/instrumentGlyphNodes';
	import { SidebarDrag } from './sidebarDrag';
	import type { SidebarSetupActions } from './sidebarActions.svelte';

	let {
		expanded,
		openId,
		recentColor,
		unavailable,
		actions,
		onTap,
		onClose,
		onLockToggle
	}: {
		expanded: boolean;
		/** The button whose sounds are on screen: its id, or `recent`. */
		openId: string | null;
		recentColor: string;
		/** Whether a folder button has nothing to open: its folder is not read yet, or not on this Mac. */
		unavailable: (button: SidebarButton) => boolean;
		actions: SidebarSetupActions;
		/** A button tapped to play, or `recent`. */
		onTap: (id: string) => void;
		onClose: () => void;
		onLockToggle: () => void;
	} = $props();

	const setup = $derived(browserModeStore.sidebarSetup);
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

	const dragging = new SidebarDrag({
		rail: () => rail,
		scrolls: () => scrolls,
		tap: (id) => actions.show(id),
		drop: (id, before) => actions.move(id, before)
	});

	const buttonOf = (id: string) => rail?.querySelector<HTMLElement>(`[data-sidebar-button="${id}"]`);

	// The button being set up stays in view, one just added at the end included.
	$effect(() => {
		const at = setup?.at;
		if (at) void tick().then(() => buttonOf(at)?.scrollIntoView?.({ block: 'nearest' }));
	});

	function playPress(id: string): PressOptions {
		return { onPress: () => onTap(id), fireOn: scrolls ? 'up' : 'down', touchAction: scrolls ? 'pan-y' : 'none' };
	}

	async function onSetupKey(e: KeyboardEvent, id: string) {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			actions.show(id);
		} else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
			e.preventDefault();
			actions.step(id, e.key === 'ArrowUp' ? -1 : 1);
			// Its place in the page changed, which takes the focus off it.
			await tick();
			buttonOf(id)?.focus();
		}
	}
</script>

{#snippet face(button: SidebarButton)}
	{#if button.kind === 'audio'}
		<span class="audio-button-icon" aria-hidden="true">
			{#if button.effect === 'guitar'}<Guitar />{:else if button.effect === 'bass'}<IconNodeGlyph iconNode={UPRIGHT_BASS} />{:else}<Mic />{/if}
		</span>
	{/if}
	<span class="category-name">{button.name}</span>
{/snippet}

<div class="vendor-buttons places-rail" class:expanded class:setup role="group" aria-label="Sidebar" bind:this={rail}>
	<!-- The first slot: Record, or while the browser is open its X and Lock. -->
	<div class="record-button-container" class:open={expanded}>
		{#if expanded}
			<!-- The X keeps its own pointer events: a tap on it must never start a take. -->
			<button
				class="close-x"
				onpointerdown={(e) => { e.preventDefault(); e.stopPropagation(); }}
				onpointerup={(e) => { e.preventDefault(); e.stopPropagation(); }}
				onclick={onClose}
				aria-label={setup?.picking ? 'Back to the button' : 'Close browser'}
			>
				<X size={32} strokeWidth={2.5} />
			</button>
			{#if !setup}
				<button class="icon-btn lock" class:on={browserModeStore.isLocked} onclick={onLockToggle} aria-label="Lock browser open">
					{#if browserModeStore.isLocked}<Lock size={32} />{:else}<LockOpen size={32} />{/if}
				</button>
			{/if}
		{:else}
			<RecordButton source="input" shape="rect" />
		{/if}
	</div>

	{#if recentInstrumentsStore.hasItems && !setup}
		<button
			class="selection-button category-button"
			class:selected={openId === 'recent'}
			style:--category-color={ink(recentColor)}
			use:press={playPress('recent')}
		>
			<span class="category-name">Recent</span>
		</button>
	{:else}
		<div class="selection-button category-button placeholder">
			<span class="category-name">Recent</span>
		</div>
	{/if}

	{#each sidebarStore.buttons as button (button.id)}
		{#if setup}
			<button
				class="selection-button category-button movable"
				class:audio-button={button.kind === 'audio'}
				class:selected={setup.at === button.id}
				class:unavailable={unavailable(button)}
				style:--category-color={ink(SIDEBAR_COLOR_HEX[button.color])}
				aria-pressed={setup.at === button.id}
				data-sidebar-button={button.id}
				data-kind={button.kind}
				onkeydown={(e) => onSetupKey(e, button.id)}
				use:drag={dragging.options(button.id)}
			>
				{@render face(button)}
				<!-- The one part of a long sidebar's button that does not scroll it. -->
				<span class="grip" style="touch-action: none" data-sidebar-grip aria-hidden="true"></span>
			</button>
		{:else}
			<button
				class="selection-button category-button"
				class:audio-button={button.kind === 'audio'}
				class:selected={openId === button.id}
				class:unavailable={unavailable(button)}
				class:is-pending={audioPart.pending === button.id}
				style:--category-color={ink(SIDEBAR_COLOR_HEX[button.color])}
				aria-label={button.kind === 'audio' ? `New ${button.name} track` : undefined}
				aria-busy={button.kind === 'audio' ? audioPart.pending === button.id : undefined}
				data-sidebar-button={button.id}
				data-kind={button.kind}
				use:press={playPress(button.id)}
			>
				{@render face(button)}
			</button>
		{/if}
	{/each}

	<button
		class="add"
		class:selected={!!setup && setup.at === null}
		aria-label="Set up the sidebar"
		aria-pressed={!!setup && setup.at === null}
		use:press={{ onPress: () => actions.show(null), touchAction: scrolls ? 'pan-y' : 'none' }}
	>
		<Plus size={28} strokeWidth={1.75} />
	</button>
</div>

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
		/* 18px on the 120px sidebar; a narrower one scales it down so "Recent"
		   still fits on one line. */
		font-size: min(var(--text-lg), calc(var(--sidebar-width) * 0.17));
		font-weight: var(--font-weight-medium);
		overflow-wrap: break-word;
		hyphens: auto;
		pointer-events: none;
	}
	.selection-button:hover { background: var(--popover); }
	.selection-button.selected { background: var(--flat-selection); }
	.selection-button.selected .category-name,
	.selection-button.selected .audio-button-icon,
	.selection-button.selected .grip { color: var(--flat-selection-fg); }
	.selection-button.placeholder { pointer-events: none; }
	.selection-button.placeholder .category-name,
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

	/* Setup: a button is held and moved. */
	.movable {
		cursor: grab;
		padding-right: 22px;
	}
	.movable:global(.is-dragged) {
		z-index: 2;
		overflow: visible;
		background: var(--popover);
		box-shadow: 0 0 0 2px var(--category-color), 0 10px 24px #000c;
		cursor: grabbing;
	}
	.grip {
		position: absolute;
		inset-block: 0;
		right: 0;
		width: 30px;
		color: var(--label);
	}
	.grip::after {
		content: '';
		position: absolute;
		right: 6px;
		top: 50%;
		width: 12px;
		height: 14px;
		margin-top: -7px;
		background: repeating-linear-gradient(currentColor 0 2px, transparent 2px 6px);
		opacity: 0.6;
	}

	.add {
		flex: 0 0 52px;
		/* After every button while a drag gives them places of their own. */
		order: 9999;
		display: grid;
		place-items: center;
		margin-top: var(--spacing-xs);
		border: 1px dashed var(--line-strong);
		border-radius: 2px;
		background: none;
		color: var(--label);
		cursor: pointer;
	}
	.add:hover { color: var(--foreground); }
	.add.selected {
		border-style: solid;
		background: var(--flat-selection);
		color: var(--flat-selection-fg);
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
	:global([data-phone-layout]) .vendor-buttons:not(.expanded) .add { margin-top: 0; }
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
