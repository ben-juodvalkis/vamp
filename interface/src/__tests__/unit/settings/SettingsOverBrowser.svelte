<!-- The browser with Settings over it, as both layouts mount them. -->
<script lang="ts">
	import DrillDownBrowser from '$lib/components/v6/browser/DrillDownBrowser.v6.svelte';
	import SettingsPage from '$lib/components/v6/settings/SettingsPage.svelte';
	import { settingsStore } from '$lib/stores/v6/settingsStore.svelte';
</script>

<DrillDownBrowser />
{#if settingsStore.open}<SettingsPage />{/if}
