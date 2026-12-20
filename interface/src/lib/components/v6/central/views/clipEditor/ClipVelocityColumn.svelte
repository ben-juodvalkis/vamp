<script lang="ts">
	/**
	 * The velocity sliders for the clip view's controls in the stack, where
	 * no note editor is drawn: Even over Level in one column, acting on the
	 * focused clip's whole set of notes (the editor's solo is not here).
	 * It pulls the rich notes itself through `useFocusedClip`, as the editor
	 * does at full screen, where this column is not drawn. The boxes are
	 * half the editor's height, so a drag moves the notes half as fast.
	 */
	import VelocitySliders from './VelocitySliders.svelte';
	import { useFocusedClip } from './useFocusedClip.svelte';

	const clip = useFocusedClip();
</script>

<VelocitySliders
	notes={clip.notes}
	clipPath={clip.clipPath}
	scopeLabel="All notes"
	perPitch={clip.isDrumRack}
	dragScale={2}
/>
