<!-- The icon of an audio button, or of one it slides out (ADR-578): the instrument its effect is an amp for, else a mic. -->
<script lang="ts">
	import Guitar from '@lucide/svelte/icons/guitar';
	import Mic from '@lucide/svelte/icons/mic';
	import type { AudioButton } from '$lib/types/sidebar';
	import IconNodeGlyph from '../tracks/TrackStrip/components/IconNodeGlyph.svelte';
	import { UPRIGHT_BASS } from '../tracks/TrackStrip/components/instrumentGlyphNodes';

	let { button }: { button: Pick<AudioButton, 'effect'> } = $props();
</script>

{#if button.effect === 'guitar'}<Guitar />{:else if button.effect === 'bass'}<IconNodeGlyph iconNode={UPRIGHT_BASS} />{:else}<Mic />{/if}
