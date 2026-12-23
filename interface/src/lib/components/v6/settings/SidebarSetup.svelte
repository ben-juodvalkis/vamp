<!--
  A page of Settings → Sidebar (ADR-580): the one that adds a button (a folder
  of Live's, or an audio track), or one button's own.
-->
<script lang="ts">
	import Mic from '@lucide/svelte/icons/mic';
	import Plus from '@lucide/svelte/icons/plus';
	import { SIDEBAR_COLOR_HEX } from '$lib/config/sidebarColors';
	import { getAdapter, placeVendorId, type PlaceInfo, type PlacesAdapter } from '$lib/services/adapters';
	import { fetchAudioInputs } from '$lib/services/audioInputs';
	import { paletteBlocks, paletteLabel, paletteTail } from '$lib/services/effectPalette';
	import type { PlacesSource } from '$lib/services/placesLive';
	import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';
	import { SIDEBAR_COLORS, type AudioButton, type AudioSetup, type FolderButton, type SidebarButton } from '$lib/types/sidebar';
	import type { DeviceTypeKey } from '$lib/config/fxGridLayout';
	import { trackInk } from '$lib/utils/formatters/trackFormatters';
	import { paintModeReactive } from '$lib/utils/paintMode.svelte';
	import { groupCounts } from '$lib/utils/placeKinds';
	import { newFolderButton, sameFolder, SIDEBAR_NAME_MAX } from '$lib/utils/sidebarButtons';
	import SidebarButtonIcon from '../browser/SidebarButtonIcon.svelte';
	import { sidebarSetup as actions } from './sidebarActions.svelte';
	import { sourceGroups, sourceLine } from './sidebarSources';

	let {
		button,
		place,
		sources,
		sourcesFailed
	}: {
		/** The button to set up; undefined for the page that adds one. */
		button: SidebarButton | undefined;
		/** The catalog of a folder button's folder; undefined until the Mac has read it. */
		place: PlaceInfo | undefined;
		sources: PlacesSource[] | null;
		sourcesFailed: boolean;
	} = $props();

	const ink = (hex: string) => trackInk(hex, paintModeReactive());

	/** The name being typed: a blank one is not saved, and gives way to the button's own when the field is left. */
	let draft = $state<string | null>(null);

	const id = $derived(button?.id);
	$effect(() => {
		void id;
		draft = null;
		openChoice = null;
	});

	/** Which of the tracks an audio button slides out is open to change, by its place in the list. */
	let openChoice = $state<number | null>(null);
	let choiceDraft = $state<string | null>(null);
	function onChoiceName(e: Event & { currentTarget: HTMLInputElement }, at: number) {
		choiceDraft = e.currentTarget.value;
		const name = choiceDraft.trim();
		if (button && name) actions.setChoice(button.id, at, { name });
	}
	function showChoice(at: number | null) {
		openChoice = at;
		choiceDraft = null;
	}

	// ── The folders Live lists ──
	let find = $state('');
	const groups = $derived(sourceGroups(sources ?? [], find));

	// ── Name ──
	function onName(e: Event & { currentTarget: HTMLInputElement }) {
		draft = e.currentTarget.value;
		const name = draft.trim();
		if (button && name) actions.edit(button.id, { name });
	}

	// ── A folder button ──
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
	/** The folders the button slides out (ADR-585): those with instruments, where it opens. */
	let slideFolders = $state.raw<string[]>([]);
	let readingSlide = 0;
	$effect(() => {
		const mine = ++readingSlide;
		if (button?.kind !== 'folder' || !place) {
			slideFolders = [];
			return;
		}
		const adapter = getAdapter(placeVendorId(place.id)) as PlacesAdapter;
		void adapter.foldersHolding(button.folder, ['instruments', 'kits']).then((found) => {
			if (mine === readingSlide) slideFolders = found;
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
	const inputChoices = (b: AudioSetup) => [...new Set([...(inputs ?? []), ...(b.input ? [b.input] : [])])];

	/** The effects this Mac has, the amps' family first: what an input most often wants. */
	const effects = $derived.by(() => {
		const blocks = paletteBlocks('audio').sort((a, b) => Number(b.family === 'guitar') - Number(a.family === 'guitar'));
		const chips = [...blocks.flatMap((b) => b.rows.flat()), ...paletteTail().map((t) => t.fx)];
		return new Set(chips.flatMap((fx) => (fx?.preset ? [fx.preset] : [])));
	});
	const effectName = (key: DeviceTypeKey) => (key === 'guitar' ? 'Guitar amp' : key === 'bass' ? 'Bass amp' : paletteLabel({ name: key, preset: key }));
	/** What a chooser offers: this Mac's effects, and the saved one even where it is not one of them. */
	const effectChoices = (b: AudioSetup) => new Set<DeviceTypeKey>([...(b.effect && !effects.has(b.effect) ? [b.effect] : []), ...effects]);
</script>

{#snippet chip(label: string, on: boolean, choose: () => void, disabled = false)}
	<button class="chip" aria-pressed={on} {disabled} onclick={choose}>{label}</button>
{/snippet}

{#snippet folderPage(b: FolderButton)}
	<h4>Opens in {folderName}</h4>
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

	<h4>A tap loads</h4>
	<div class="chips" role="group" aria-label="A tap loads">
		{@render chip('Nothing, just open', !b.patch && !b.starter, () => actions.setPatch(b.id, null))}
		{#if b.patch}
			{@render chip(b.patch.name, true, () => actions.pick(b.id), !hasInstruments)}
		{/if}
		{@render chip(b.patch ? 'Choose another…' : 'Choose a patch…', false, () => actions.pick(b.id), !hasInstruments)}
	</div>
	{#if b.patch?.missing}
		<p>“{b.patch.name}” is not found now, so a tap just opens the folder.</p>
	{:else if place && !hasInstruments}
		<p>This folder holds no instruments, so a tap just opens it.</p>
	{:else if b.starter && !b.patch}
		<p>Vamp picks one as soon as the Mac has read the folder.</p>
	{/if}

	{#if slideFolders.length}
		<h4>Letting go on a folder loads</h4>
		<p class="lead">Hold the button in the sidebar and slide to a folder. One without a patch of its own loads the first preset in it.</p>
		<div class="sources" role="group" aria-label="Letting go on a folder loads">
			{#each slideFolders as name (name)}
				{@const path = [...b.folder, name]}
				{@const patch = b.folderPatches?.find((f) => sameFolder(f.path, path))?.patch}
				<div class="folder-patch">
					<button class="source" data-folder={name} onclick={() => actions.pick(b.id, path)}>
						<span class="source-text">{name}<small>{patch ? (patch.missing ? `${patch.name} (not found now)` : patch.name) : 'Choose a patch…'}</small></span>
					</button>
					{#if patch}
						<button class="chip" aria-label="{name}: load the first preset in it" onclick={() => actions.setFolderPatch(b.id, path, null)}>Clear</button>
					{/if}
				</div>
			{/each}
		</div>
	{/if}
{/snippet}

{#snippet inputAndEffect(s: AudioSetup, set: (change: Partial<AudioSetup>) => void)}
	<h4>Input</h4>
	<div class="chips" role="group" aria-label="Input">
		{@render chip('Live’s default', !s.input, () => set({ input: '' }))}
		{#each inputChoices(s) as name (name)}
			{@render chip(name, s.input === name, () => set({ input: name }))}
		{/each}
	</div>
	<p>{inputNote}</p>

	<h4>Effect</h4>
	<div class="chips" role="group" aria-label="Effect">
		{@render chip('None', !s.effect, () => set({ effect: '' }))}
		{#each effectChoices(s) as key (key)}
			{@render chip(effectName(key), s.effect === key, () => set({ effect: key }))}
		{/each}
	</div>
{/snippet}

{#snippet audioPage(b: AudioButton)}
	{@const choices = b.choices ?? []}
	<h4>Slides out</h4>
	<p class="lead">Hold the button in the sidebar and slide to one of these. A tap on the button makes the plain track set up under them.</p>
	<div class="sources" role="group" aria-label="Slides out">
		{#each choices as c, i (i)}
			<button class="source" aria-expanded={openChoice === i} data-choice={c.name} onclick={() => showChoice(openChoice === i ? null : i)}>
				<span class="choice-icon" aria-hidden="true"><SidebarButtonIcon button={c} /></span>
				<span class="source-text">{c.name}<small>{c.input || 'Live’s default'} · {c.effect ? effectName(c.effect) : 'No effect'}</small></span>
			</button>
		{/each}
		<button
			class="source"
			onclick={() => {
				const at = choices.length;
				actions.setChoice(b.id, at, {});
				showChoice(at);
			}}
		>
			<Plus size={24} strokeWidth={1.75} aria-hidden="true" />
			<span class="source-text">Add a track</span>
		</button>
	</div>
	{#if openChoice !== null && choices[openChoice]}
		{@const at = openChoice}
		{@const c = choices[at]}
		<div class="choice" role="group" aria-label={c.name}>
			<h4><label for="sidebar-choice-name">Name</label></h4>
			<input
				id="sidebar-choice-name"
				maxlength={SIDEBAR_NAME_MAX}
				autocomplete="off"
				value={choiceDraft ?? c.name}
				oninput={(e) => onChoiceName(e, at)}
				onblur={() => (choiceDraft = null)}
				onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
			/>
			{@render inputAndEffect(c, (change) => actions.setChoice(b.id, at, change))}
			<div class="foot">
				<button
					class="chip remove"
					onclick={() => {
						actions.setChoice(b.id, at, null);
						showChoice(null);
					}}>Take {c.name} off</button>
			</div>
		</div>
	{/if}

	<h3 class="own">A tap on the button</h3>
	{@render inputAndEffect(b, (change) => actions.edit(b.id, change))}
{/snippet}

<div data-sidebar-setup={button ? button.kind : 'add'}>
	{#if button}
		{#key button.id}
			<h3>{button.kind === 'audio' ? 'Audio track button' : 'Folder button'}</h3>
			<h4><label for="sidebar-name">Name</label></h4>
			<input
				id="sidebar-name"
				maxlength={SIDEBAR_NAME_MAX}
				autocomplete="off"
				value={draft ?? button.name}
				oninput={onName}
				onblur={() => (draft = null)}
				onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
			/>
			<h4>Color</h4>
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
		<h3>Add a button</h3>

		<h4>Audio track</h4>
		<div class="sources">
			<button class="source" onclick={() => actions.addAudio()}>
				<Mic size={24} strokeWidth={1.75} aria-hidden="true" />
				<span class="source-text">Audio track<small>An input, and an effect if you want one</small></span>
			</button>
		</div>

		<h4><label for="sidebar-find">Folder</label></h4>
		<input id="sidebar-find" type="search" placeholder="Find a folder" autocomplete="off" bind:value={find} />
		{#each groups as group (group.title)}
			<h5>{group.title}</h5>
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

<style>
	h3 {
		margin: 0 0 var(--spacing-xs);
		font-size: 1.5rem;
		font-weight: 600;
		line-height: 1.15;
	}
	h4 {
		margin: var(--spacing-xl) 0 var(--spacing-sm);
		font-size: 1rem;
		font-weight: 600;
	}
	h5 {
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
	.lead { margin-bottom: var(--spacing-sm); }
	.folder-patch {
		display: flex;
		gap: var(--spacing-xs);
		min-width: 0;
	}
	.folder-patch .source { flex: 1; }
	.source[aria-expanded='true'] {
		border-color: var(--foreground);
		background: var(--popover);
	}
	.choice-icon { flex: none; }
	.choice-icon :global(svg) {
		display: block;
		width: 24px;
		height: 24px;
	}
	/* The open one's own settings, set off from the button's. */
	.choice {
		margin-top: var(--spacing-md);
		padding: 0 var(--spacing-lg) var(--spacing-lg);
		border: 1px solid var(--line-strong);
		border-radius: 2px;
	}
	h3.own { margin-top: var(--spacing-xl); }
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

	@media (hover: hover) {
		.chip:not(:disabled):not([aria-pressed='true']):hover,
		.source:hover { background: var(--popover); }
	}
</style>
