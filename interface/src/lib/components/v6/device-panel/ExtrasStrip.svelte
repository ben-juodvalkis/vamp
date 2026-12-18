<script lang="ts">
	/**
	 * The strip of extras over the effect rows (ADR-570): one slim chip per
	 * effect the rows have no place for, in chain order. A tap opens its
	 * view, as a tap on a chain cell does; the one whose view is up is lit.
	 * An effect on its way into Live is dashed until it lands.
	 */
	import type { Extra } from './effectExtras';
	import type { DeviceRecord } from '$lib/stores/v3/normalized.svelte';
	import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
	import { familyInkHex } from '$lib/services/effectPalette';
	import { press } from '$lib/actions/press';
	import EffectGlyph from './chain/EffectGlyph.svelte';
	import { effectGlyph } from './chain/effectGlyphs';

	interface Props {
		extras: Extra<DeviceRecord>[];
		/** The device whose view is up. */
		shownPath: string | null;
		/** A device path still on its way into Live. */
		isLanding: (devicePath: string) => boolean;
		onOpen: (device: DeviceRecord) => void;
	}
	let { extras, shownPath, isLanding, onOpen }: Props = $props();

	const isOn = (device: DeviceRecord) => (selectedTrackStore.paramValueArmed(selectedTrackStore.paramPath(device, 0)) ?? 1) > 0;
</script>

<div class="extras" role="group" aria-label="More effects on this track" data-debug="effect-extras">
	{#each extras as extra (extra.key)}
		{@const landing = isLanding(extra.device.devicePath)}
		{@const glyph = effectGlyph(extra.type ?? extra.device.name)}
		<button
			type="button"
			class="extra"
			class:shown={extra.device.devicePath === shownPath}
			class:landing
			class:off={!landing && !isOn(extra.device)}
			style:--chip-ink={familyInkHex(extra.family) ?? 'var(--fg-tertiary)'}
			aria-label="Open {extra.device.name}"
			data-device-path={extra.device.devicePath}
			use:press={{ onPress: () => onOpen(extra.device), touchAction: 'none', disabled: landing }}
		>
			{#if glyph}<span class="glyph"><EffectGlyph strokes={glyph} /></span>{/if}
			<span class="name">{extra.label}</span>
		</button>
	{/each}
</div>

<style>
	.extras {
		min-width: 0;
		min-height: 0;
		display: flex;
		gap: 8px;
	}
	.extra {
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
		cursor: pointer;
		overflow: hidden;
		-webkit-tap-highlight-color: transparent;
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
	.extra.off,
	.extra.landing {
		color: var(--muted-foreground);
	}
	.extra.off .glyph {
		color: var(--muted-foreground);
	}
	.extra.landing {
		border-style: dashed;
	}
	/* The chosen one of a set is a solid block (ADR-544). */
	.extra:active,
	.extra.shown {
		border-color: var(--on-bg);
		background: var(--on-bg);
		color: var(--on-fg);
	}
	.extra:active .glyph,
	.extra.shown .glyph {
		color: var(--on-fg);
	}
</style>
