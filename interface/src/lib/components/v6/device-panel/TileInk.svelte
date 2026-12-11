<script lang="ts">
	/** Draws the tiles inside it in `ink` rather than the track's (ADR-563); `narrow`, one unit wide, draws an XY as its Y slider. */
	import type { Snippet } from 'svelte';
	import { provideTileInk } from './tileInk';

	let { ink, narrow = false, children }: { ink: string | undefined; narrow?: boolean; children: Snippet } = $props();
	provideTileInk(() => ink, () => narrow);
</script>

{@render children()}
