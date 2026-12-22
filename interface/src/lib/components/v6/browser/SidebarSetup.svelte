<!--
  Setting up the sidebar (ADR-579), beside the sidebar itself: the page that
  adds a button (a folder of Live's, or an audio track), or one button's own
  page. Everything is saved as it is changed; the line at the foot says what
  just happened and holds the Undo for a removal.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import Mic from '@lucide/svelte/icons/mic';
	import { SIDEBAR_COLOR_HEX } from '$lib/config/sidebarColors';
	import { getAdapter, placeVendorId, type PlaceInfo, type PlacesAdapter } from '$lib/services/adapters';
	import { fetchAudioInputs } from '$lib/services/audioInputs';
	import { paletteBlocks, paletteLabel, paletteTail } from '$lib/services/effectPalette';
	import { fetchPlacesListing, PLACES_CHANGED_EVENT, type PlacesSource } from '$lib/services/placesLive';
	import { browserModeStore } from '$lib/stores/v6/browserModeStore.svelte';
	import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';
	import { SIDEBAR_COLORS, type AudioButton, type FolderButton } from '$lib/types/sidebar';
	import type { DeviceTypeKey } from '$lib/config/fxGridLayout';
	import { trackInk } from '$lib/utils/formatters/trackFormatters';
	import { logger } from '$lib/utils/logger';
	import { paintModeReactive } from '$lib/utils/paintMode.svelte';
	import { groupCounts } from '$lib/utils/placeKinds';
	import { newFolderButton, SIDEBAR_NAME_MAX } from '$lib/utils/sidebarButtons';
	import type { SidebarSetupActions } from './sidebarActions.svelte';
	import { sourceGroups, sourceLine } from './sidebarSources';

	let {
		actions,
		placeOf
	}: {
		actions: SidebarSetupActions;
		/** The catalog of a button's folder, by the folder's key; undefined until the Mac has read it. */
		placeOf: (key: string) => PlaceInfo | undefined;
	} = $props();

	const setup = $derived(browserModeStore.sidebarSetup);
	const at = $derived(setup?.at ?? null);
	const button = $derived(sidebarStore.byId(at));
	const ink = (hex: string) => trackInk(hex, paintModeReactive());

	/** What the line at the foot says while nothing has just happened. */
	const standing = $derived(
		button ? 'Changes are saved as you make them.' : `The red X goes back to ${setup?.fromSettings ? 'Settings' : 'playing'}.`
	);

	/** The name being typed: a blank one is not saved, and gives way to the button's own when the field is left. */
	let draft = $state<string | null>(null);

	// A page always opens at its top.
	let scroller = $state<HTMLElement | null>(null);
	$effect(() => {
		void at;
		draft = null;
		scroller?.scrollTo?.({ top: 0 });
	});

	// ── The folders Live lists ──
	let sources = $state.raw<PlacesSource[] | null>(null);
	let sourcesFailed = $state(false);
	let find = $state('');
	const groups = $derived(sourceGroups(sources ?? [], find));

	async function readSources() {
		try {
			sources = (await fetchPlacesListing()).sources;
			sourcesFailed = false;
		} catch (err) {
			sourcesFailed = !sources;
			logger.warn('Sidebar setup: no list of folders', { component: 'SidebarSetup', err: String(err) });
		}
	}
	onMount(() => {
		void readSources();
		window.addEventListener(PLACES_CHANGED_EVENT, readSources);
		return () => window.removeEventListener(PLACES_CHANGED_EVENT, readSources);
	});

	// ── Name ──
	function onName(e: Event & { currentTarget: HTMLInputElement }) {
		draft = e.currentTarget.value;
		const name = draft.trim();
		if (button && name) actions.edit(button.id, { name });
	}

	// ── A folder button ──
	const place = $derived(button?.kind === 'folder' ? placeOf(button.place) : undefined);
	const source = $derived(button?.kind === 'folder' ? sources?.find((s) => s.key === button.place) : undefined);
	const folderName = $derived(place?.name ?? source?.name ?? button?.name ?? '');
	const hasInstruments = $derived.by(() => {
		const counts = groupCounts(place?.kinds);
		return !!(counts.instruments || counts.kits);
	});

	/** The folders to choose from: the Place's own, then those inside each one chosen. */
	let levels = $state.raw<string[][] | null>(null);
	let reading = 0;
	$effect(() => {
		const mine = ++reading;
		if (button?.kind !== 'folder' || !place) {
			levels = null;
			return;
		}
		const { folder } = button;
		const adapter = getAdapter(placeVendorId(place.id)) as PlacesAdapter;
		void Promise.all([...folder, ''].map((_, i) => adapter.allFolders(folder.slice(0, i)))).then((found) => {
			if (mine === reading) levels = found;
		});
	});
	const folderGone = $derived(
		button?.kind === 'folder' && !!levels && button.folder.some((name, i) => levels![i] && !levels![i].includes(name))
	);

	// ── An audio button ──
	/** Live's inputs; undefined while asking, null when Live did not answer. */
	let inputs = $state.raw<string[] | null | undefined>(undefined);
	const isAudio = $derived(button?.kind === 'audio');
	$effect(() => {
		if (!isAudio) return;
		inputs = undefined;
		void fetchAudioInputs().then((names) => (inputs = names));
	});
	const inputNote = $derived(
		inputs === undefined
			? 'Asking Live for its inputs…'
			: inputs === null
				? 'Live did not answer. If it is open, restart it once: it is running an older Vamp.'
				: inputs.length
					? 'The names are the ones Live shows in an audio track’s input menu.'
					: 'Live lists its inputs on an audio track, and this set has none. Add one, then come back.'
	);
	/** What a chooser offers: Live's names, and the saved one even where Live does not list it now. */
	const inputChoices = (b: AudioButton) => [...new Set([...(inputs ?? []), ...(b.input ? [b.input] : [])])];

	/** The effects this Mac has, the amps' family first: what an input most often wants. */
	const effects = $derived.by(() => {
		const blocks = paletteBlocks('audio').sort((a, b) => Number(b.family === 'guitar') - Number(a.family === 'guitar'));
		const chips = [...blocks.flatMap((b) => b.rows.flat()), ...paletteTail().map((t) => t.fx)];
		return new Set(chips.flatMap((fx) => (fx?.preset ? [fx.preset] : [])));
	});
	const effectName = (key: DeviceTypeKey) =>
		key === 'guitar' ? 'Guitar amp' : key === 'bass' ? 'Bass amp' : paletteLabel({ name: key, preset: key });
	/** What a chooser offers: this Mac's effects, and the saved one even where it is not one of them. */
	const effectChoices = (b: AudioButton) => new Set<DeviceTypeKey>([...(b.effect && !effects.has(b.effect) ? [b.effect] : []), ...effects]);
</script>

{#snippet chip(label: string, on: boolean, choose: () => void, disabled = false)}
	<button class="chip" aria-pressed={on} {disabled} onclick={choose}>{label}</button>
{/snippet}

{#snippet folderPage(b: FolderButton)}
	<h3>Opens in {folderName}</h3>
	{#if !place}
		<p>
			{#if source && !source.present}
				This folder is not on this Mac now. The button works again once it is back.
			{:else}
				The Mac is reading the folder…
			{/if}
		</p>
	{:else}
		{#each levels ?? [[]] as names, i (i)}
			{#if i === 0 || names.length}
				<div class="chips" role="group" aria-label={i === 0 ? `Folders in ${folderName}` : `Folders in ${b.folder[i - 1]}`}>
					{@render chip(i === 0 ? 'The whole folder' : `All of ${b.folder[i - 1]}`, b.folder.length === i, () => actions.openIn(b.id, b.folder.slice(0, i)))}
					{#each names as name (name)}
						{@render chip(name, b.folder[i] === name, () => actions.openIn(b.id, [...b.folder.slice(0, i), name]))}
					{/each}
				</div>
			{/if}
		{/each}
		{#if folderGone}
			<p>“{b.folder.join(' › ')}” is not in it now, so the button opens the whole folder.</p>
		{/if}
	{/if}

	<h3>A tap loads</h3>
	<div class="chips" role="group" aria-label="A tap loads">
		{@render chip('Nothing, just open', !b.patch && !b.starter, () => actions.setPatch(b.id, null))}
		{#if b.patch}
			{@render chip(b.patch.name, true, () => browserModeStore.pickButtonPatch(), !hasInstruments)}
		{/if}
		{@render chip(b.patch ? 'Choose another…' : 'Choose a patch…', false, () => browserModeStore.pickButtonPatch(), !hasInstruments)}
	</div>
	{#if b.patch?.missing}
		<p>“{b.patch.name}” is not found now, so a tap just opens the folder.</p>
	{:else if place && !hasInstruments}
		<p>This folder holds no instruments, so a tap just opens it.</p>
	{:else if b.starter && !b.patch}
		<p>Vamp picks one as soon as the Mac has read the folder.</p>
	{/if}
{/snippet}

{#snippet audioPage(b: AudioButton)}
	<h3>Input</h3>
	<div class="chips" role="group" aria-label="Input">
		{@render chip('Live’s default', !b.input, () => actions.edit(b.id, { input: '' }))}
		{#each inputChoices(b) as name (name)}
			{@render chip(name, b.input === name, () => actions.edit(b.id, { input: name }))}
		{/each}
	</div>
	<p>{inputNote}</p>

	<h3>Effect</h3>
	<div class="chips" role="group" aria-label="Effect">
		{@render chip('None', !b.effect, () => actions.edit(b.id, { effect: '' }))}
		{#each effectChoices(b) as key (key)}
			{@render chip(effectName(key), b.effect === key, () => actions.edit(b.id, { effect: key }))}
		{/each}
	</div>
{/snippet}

<div class="setup-pane" data-sidebar-setup={button ? button.kind : 'add'}>
	<div class="scroller" bind:this={scroller}>
		{#if button}
			{#key button.id}
				<h2>{button.kind === 'audio' ? 'Audio track button' : 'Folder button'}</h2>
				<h3><label for="sidebar-name">Name</label></h3>
				<input
					id="sidebar-name"
					maxlength={SIDEBAR_NAME_MAX}
					autocomplete="off"
					value={draft ?? button.name}
					oninput={onName}
					onblur={() => (draft = null)}
					onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
				/>
				<h3>Color</h3>
				<div class="chips" role="group" aria-label="Color">
					{#each SIDEBAR_COLORS as color (color)}
						<button
							class="swatch"
							style:--k={ink(SIDEBAR_COLOR_HEX[color])}
							aria-label={color}
							aria-pressed={button.color === color}
							onclick={() => actions.edit(button.id, { color })}
						></button>
					{/each}
				</div>
				{#if button.kind === 'folder'}{@render folderPage(button)}{:else}{@render audioPage(button)}{/if}
				<div class="foot">
					<button class="chip remove" onclick={() => actions.remove(button.id)}>Remove button</button>
				</div>
			{/key}
		{:else}
			<h2>Set up the sidebar</h2>
			<p>Drag a button in the sidebar to move it. Tap one to change it. Add one here.</p>

			<h3>Audio track</h3>
			<div class="sources">
				<button class="source" onclick={() => actions.addAudio()}>
					<Mic size={24} strokeWidth={1.75} aria-hidden="true" />
					<span class="source-text">Audio track<small>An input, and an effect if you want one</small></span>
				</button>
			</div>

			<h3><label for="sidebar-find">Folder</label></h3>
			<input id="sidebar-find" type="search" placeholder="Find a folder" autocomplete="off" bind:value={find} />
			{#each groups as group (group.title)}
				<h4>{group.title}</h4>
				<div class="sources">
					{#each group.sources as s (s.key)}
						{@const line = sourceLine(s, sidebarStore.usesOf(s.key))}
						<button
							class="source"
							style:--k={ink(SIDEBAR_COLOR_HEX[newFolderButton('', s).color])}
							data-source={s.key}
							onclick={() => actions.addFolder(s)}
						>
							<span class="source-bar" aria-hidden="true"></span>
							<span class="source-text">{s.name}{#if line}<small>{line}</small>{/if}</span>
						</button>
					{/each}
				</div>
			{:else}
				<p class="empty">
					{#if sourcesFailed}
						The Mac did not answer. Check that Vamp is running on it, then come back.
					{:else if !sources}
						Reading the folders in Live’s browser…
					{:else}
						Nothing by that name.
					{/if}
				</p>
			{/each}
			{#if sources}
				<p class="absent-note">A folder that is not here yet: add it in Live’s browser (Places → Add Folder…), and it appears within seconds.</p>
			{/if}
		{/if}
	</div>

	<div class="note" role="status">
		<span>{actions.note || standing}</span>
		{#if actions.removed}
			<button class="chip" onclick={() => actions.undo()}>Undo</button>
		{/if}
	</div>
</div>

<style>
	.setup-pane {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
		background: var(--card);
		border-radius: 2px;
	}
	.scroller {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: var(--spacing-xl);
	}
	h2 {
		margin: 0 0 var(--spacing-xs);
		font-size: 1.5rem;
		font-weight: 600;
		line-height: 1.15;
	}
	h3 {
		margin: var(--spacing-xl) 0 var(--spacing-sm);
		font-size: 1rem;
		font-weight: 600;
	}
	h4 {
		margin: var(--spacing-lg) 0 var(--spacing-sm);
		font-size: 0.9375rem;
		font-weight: var(--font-weight-medium);
		color: var(--label);
	}
	p {
		max-width: 66ch;
		margin: 0;
		font-size: 0.9375rem;
		line-height: 1.45;
		color: var(--label);
	}
	.chips + p { margin-top: var(--spacing-sm); }
	.empty,
	.absent-note { margin-top: var(--spacing-lg); }

	/* 16px, or Safari zooms the page into the field. */
	input {
		display: block;
		width: 100%;
		max-width: 420px;
		min-height: var(--height-touch, 44px);
		padding: var(--spacing-sm) var(--spacing-md);
		border: 1px solid var(--line-strong);
		border-radius: 2px;
		background: var(--surface-well);
		color: var(--foreground);
		font-size: 1rem;
	}

	/* The field's own clear button is drawn blue. */
	input::-webkit-search-cancel-button { filter: grayscale(1) brightness(1.6); }

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-sm);
	}
	.chips + .chips {
		margin-top: var(--spacing-sm);
		padding-top: var(--spacing-sm);
		border-top: 1px solid var(--line-strong);
	}
	.chip {
		min-height: var(--height-touch, 44px);
		max-width: 100%;
		padding: var(--spacing-xs) var(--spacing-md);
		border: 1px solid var(--line-strong);
		border-radius: 2px;
		background: var(--surface-well);
		color: var(--foreground);
		font-size: 0.9375rem;
		overflow-wrap: anywhere;
		touch-action: manipulation;
		cursor: pointer;
	}
	.chip[aria-pressed='true'] {
		background: var(--on-bg);
		color: var(--on-fg);
		font-weight: 600;
	}
	.chip:disabled {
		color: var(--flat-disabled-fg);
		cursor: default;
	}
	.swatch {
		width: 44px;
		height: 44px;
		padding: 0;
		border: 0;
		border-radius: 2px;
		background: var(--k);
		touch-action: manipulation;
		cursor: pointer;
	}
	.swatch[aria-pressed='true'] { box-shadow: 0 0 0 2px var(--card), 0 0 0 4px var(--foreground); }

	.sources {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 210px), 1fr));
		gap: var(--spacing-sm);
	}
	.source {
		display: flex;
		align-items: center;
		gap: var(--spacing-md);
		min-width: 0;
		min-height: 60px;
		padding: var(--spacing-sm) var(--spacing-md);
		border: 1px solid var(--line-strong);
		border-radius: 2px;
		background: var(--surface-well);
		color: var(--foreground);
		font-size: 1rem;
		text-align: left;
		touch-action: manipulation;
		cursor: pointer;
	}
	.source-bar {
		flex: none;
		align-self: stretch;
		width: 6px;
		border-radius: 2px;
		background: var(--k);
	}
	.source-text {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.source small {
		display: block;
		font-size: 0.8125rem;
		line-height: 1.35;
		color: var(--label);
	}

	.foot {
		display: flex;
		justify-content: flex-end;
		margin-top: var(--spacing-xl);
		padding-top: var(--spacing-lg);
		border-top: 1px solid var(--line-strong);
	}
	.remove { color: var(--act-rec); }

	.note {
		display: flex;
		align-items: center;
		gap: var(--spacing-md);
		min-height: 52px;
		padding: var(--spacing-xs) var(--spacing-xl);
		border-top: 1px solid var(--line-strong);
		font-size: 0.9375rem;
		color: var(--label);
	}

	@media (hover: hover) {
		.chip:not(:disabled):not([aria-pressed='true']):hover,
		.source:hover { background: var(--popover); }
	}
	:global([data-phone-layout]) .scroller { padding: var(--spacing-md); }
	:global([data-phone-layout]) .note { padding-inline: var(--spacing-md); }
</style>
