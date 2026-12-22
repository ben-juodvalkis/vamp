<script lang="ts">
	/**
	 * Settings → Library, above the folders: what the sidebar's buttons load.
	 * Each Place's default patch (ADR-577), which a tap on the Place puts on a
	 * track as it opens, and the Live input each of Guitar, Bass and Mic
	 * records (ADR-578).
	 *
	 * Choose opens the browser on the Place, and the next patch tapped there is
	 * its default. The inputs are Live's own names, asked of Live each time
	 * this section comes up: an audio interface can be swapped at any time.
	 */
	import { onMount } from 'svelte';
	import { fetchAudioInputs } from '$lib/services/audioInputs';
	import { AUDIO_BUTTON_LABELS } from '$lib/services/audioPart.svelte';
	import { getPlacesIndex, kindsMatch, placeVendorId } from '$lib/services/adapters/placesAdapter';
	import { PLACES_CHANGED_EVENT } from '$lib/services/placesLive';
	import { browserModeStore } from '$lib/stores/v6/browserModeStore.svelte';
	import { settingsStore } from '$lib/stores/v6/settingsStore.svelte';
	import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';
	import { AUDIO_BUTTONS, type AudioButton } from '$lib/types/sidebar';
	import type { KindGroup } from '$lib/utils/placeKinds';
	import { logger } from '$lib/utils/logger';

	const INSTRUMENTS: ReadonlySet<KindGroup> = new Set<KindGroup>(['instruments', 'kits']);

	/** The rail's Places that hold an instrument: one of samples or effects alone has nothing to load on a tap. */
	let rail = $state.raw<{ id: string; name: string }[]>([]);
	/** Live's inputs; undefined until it has answered, null when it did not. */
	let inputs = $state.raw<string[] | null | undefined>(undefined);
	let saveError = $state('');

	async function readRail() {
		try {
			const { places } = await getPlacesIndex();
			rail = places
				.filter((p) => !p.hidden && kindsMatch(p.kinds, INSTRUMENTS))
				.map((p) => ({ id: placeVendorId(p.id), name: p.name }));
		} catch (err) {
			logger.warn('No Places for the default patches', { component: 'SidebarButtonsCard', err: String(err) });
		}
	}

	onMount(() => {
		const changed = () => void readRail();
		changed();
		void sidebarStore.refresh();
		window.addEventListener(PLACES_CHANGED_EVENT, changed);
		return () => window.removeEventListener(PLACES_CHANGED_EVENT, changed);
	});

	const showing = $derived(settingsStore.section === 'places');
	$effect(() => {
		if (showing) void fetchAudioInputs().then((names) => (inputs = names));
	});

	const inputNote = $derived.by(() => {
		if (inputs === undefined) return 'Asking Live for its inputs…';
		if (inputs === null) return 'Live did not answer. If it is open, restart it once: it is running an older Vamp.';
		if (inputs.length === 0) return 'Live lists its inputs on an audio track, and this set has none. Add one, then come back.';
		return 'The names are the ones Live shows in an audio track’s input menu.';
	});

	/** Live's inputs, and the saved one even while Live does not list it (its interface is unplugged). */
	function optionsFor(button: AudioButton): string[] {
		const saved = sidebarStore.inputOf(button);
		const names = inputs ?? [];
		return saved && !names.includes(saved) ? [saved, ...names] : names;
	}

	function choose(place: string) {
		settingsStore.closeSettings();
		browserModeStore.openToPickDefault(place);
	}

	async function save(change: Promise<void>) {
		saveError = '';
		try {
			await change;
		} catch (err) {
			saveError = err instanceof Error ? err.message : String(err);
		}
	}
</script>

<div class="set-section sidebar-buttons" data-debug="sidebar-buttons">
	{#if saveError}
		<p class="set-lead"><span class="set-save-error" role="alert">Not saved: {saveError}</span></p>
	{/if}

	{#if rail.length}
		<section class="set-group" data-debug="default-patches">
			<h3 class="set-group-title">Default patches</h3>
			<div class="set-list">
				{#each rail as place (place.id)}
					{@const patch = sidebarStore.defaultOf(place.id)}
					<div class="set-row" data-default-place={place.id}>
						<span class="set-row-main">
							<span class="set-row-label">{place.name}</span>
							<span class="set-row-sub" data-default-patch>{patch?.name ?? 'None: a tap opens the browser'}</span>
						</span>
						{#if patch}
							<button class="set-btn set-btn-quiet set-btn-small" aria-label="Clear {place.name}’s default" onclick={() => save(sidebarStore.setDefault(place.id, null))}>
								Clear
							</button>
						{/if}
						<button class="set-btn set-btn-small" aria-label="Choose {place.name}’s default" onclick={() => choose(place.id)}>
							{patch ? 'Change' : 'Choose'}
						</button>
					</div>
				{/each}
			</div>
			<p class="set-note">
				A tap on the Place loads its default and opens the browser on it. In the browser, holding a patch makes it the default too.
			</p>
		</section>
	{/if}

	<section class="set-group" data-debug="audio-button-inputs">
		<h3 class="set-group-title">Guitar, Bass and Mic inputs</h3>
		<div class="set-list">
			{#each AUDIO_BUTTONS as button (button)}
				<label class="set-row">
					<span class="set-row-main"><span class="set-row-label">{AUDIO_BUTTON_LABELS[button]}</span></span>
					<select
						class="set-select"
						value={sidebarStore.inputOf(button)}
						onchange={(e) => save(sidebarStore.setInput(button, e.currentTarget.value))}
						data-audio-input={button}
					>
						<option value="">Not set</option>
						{#each optionsFor(button) as name (name)}
							<option value={name}>{name}</option>
						{/each}
					</select>
				</label>
			{/each}
		</div>
		<p class="set-note">{inputNote}</p>
	</section>
</div>

<style>
	.sidebar-buttons {
		margin-bottom: var(--spacing-2xl);
	}
	.set-select {
		width: min(50%, 16rem);
	}
</style>
