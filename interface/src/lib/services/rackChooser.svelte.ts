/**
 * The chooser of the rack on screen (ADR-589): its preset file says which
 * control picks its chains and where, Live says how many chains it has and
 * what they are called now.
 */
import { untrack } from 'svelte';
import constants from '$config/constants.json';
import { selectedTrackStore, type DeviceRecord } from '$lib/stores/v6/selectedTrackStore.svelte';
import { parseChainNames, rackChooserFrom, type RackChooser, type RackChooserFile } from '$lib/utils/rackChooser';

const CHAIN_NAMES = 'chain_names';

/** Follow a rack's chooser. Call while a component initializes. */
export function useRackChooser(getRack: () => DeviceRecord | null | undefined): { readonly current: RackChooser | null } {
	const path = $derived(getRack()?.devicePath);
	const name = $derived(getRack()?.name);
	let files = $state.raw<RackChooserFile[] | null>(null);

	$effect(() => {
		if (path) return selectedTrackStore.subscribeProperty(path, CHAIN_NAMES);
	});

	$effect(() => {
		void path;
		const wanted = name;
		untrack(() => (files = null));
		if (!wanted) return;
		let live = true;
		fetch(`/api/rack-chooser?name=${encodeURIComponent(wanted)}`)
			.then((r) => (r.ok ? r.json() : null))
			.then((body: { files?: RackChooserFile[] } | null) => {
				if (live) files = body?.files ?? [];
			})
			.catch(() => {
				if (live) files = [];
			});
		return () => {
			live = false;
		};
	});

	const current = $derived.by(() => {
		const rack = getRack();
		// Until the files answer, nothing: a guess first would flash.
		if (!rack || files === null) return null;
		return rackChooserFrom(
			files,
			selectedTrackStore.paramNamesForDevice(rack),
			parseChainNames(selectedTrackStore.propertyValue(rack.devicePath, CHAIN_NAMES)),
			constants.ui.rackChooserMacros
		);
	});
	return {
		get current() {
			return current;
		}
	};
}
