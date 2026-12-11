<script lang="ts">
	import ChainOverview from '$lib/components/v6/device-panel/ChainOverview.svelte';
	import EffectRows from '$lib/components/v6/device-panel/EffectRows.svelte';
	import { usePadHand } from '$lib/components/v6/device-panel/usePadHand.svelte';
	import { press } from '$lib/actions/press';
	usePadHand();

	// The FX section is the two fixed rows (ADR-563). The rows' Chain button
	// is hidden (Ben, 2026-12-11): EffectRows draws it only when handed
	// `onShowChain`, so passing it again brings the chain back.
	let showChain = $state(false);
</script>

<div class="glass-panel-subtle h-full flex flex-col relative" style="border-color: transparent; background: transparent; backdrop-filter: none;">
	{#if showChain}
		<ChainOverview />
		<button
			type="button"
			class="rows-button"
			use:press={{ onPress: () => (showChain = false), touchAction: 'none' }}
			aria-label="Back to the effect rows"
			data-debug="chain-rows-back"
		>Rows</button>
	{:else}
		<EffectRows />
	{/if}
</div>

<style>
	/* Bottom right, clear of the palette's chevron and the scope chip. */
	.rows-button {
		position: absolute;
		right: 4px;
		bottom: 4px;
		z-index: 5;
		height: calc(var(--strip-band-h, 56px) / 2);
		padding-inline: 12px;
		border: 1px solid var(--line-strong);
		border-radius: 2px;
		background: var(--secondary);
		color: var(--label, var(--foreground));
		font-size: 0.75rem;
		font-weight: 600;
	}
</style>
