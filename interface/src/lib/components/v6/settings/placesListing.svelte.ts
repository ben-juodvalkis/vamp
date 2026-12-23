/**
 * What Settings asks the Mac about its library while it is open
 * (`/api/places/list`): the folders Live lists, where the Vamp Devices folder
 * is, and whether this Mac has been set up. Created by `SettingsPage`; `finish` is the first-run
 * checklist's last word, which saves the sidebar as it stands and so ends the
 * first run even when nothing in it was changed.
 */
import { fetchPlacesListing, PLACES_CHANGED_EVENT, type PlacesListing } from '$lib/services/placesLive';
import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';
import { logger } from '$lib/utils/logger';

export function createPlacesListing() {
	let listing = $state<PlacesListing | null>(null);
	let failed = $state(false);
	let saveError = $state('');
	let saving = $state(false);

	async function refresh() {
		try {
			listing = await fetchPlacesListing();
			failed = false;
		} catch (err) {
			failed = !listing;
			logger.warn('Settings: no Places listing', { component: 'placesListing', err: String(err) });
		}
	}

	return {
		get listing() {
			return listing;
		},
		/** The Mac did not answer, and never has. */
		get failed() {
			return failed;
		},
		get saveError() {
			return saveError;
		},
		get saving() {
			return saving;
		},
		/** Read the listing now and again whenever the Mac says the catalog changed. Returns the teardown. */
		watch(): () => void {
			const read = () => void refresh();
			read();
			window.addEventListener(PLACES_CHANGED_EVENT, read);
			return () => window.removeEventListener(PLACES_CHANGED_EVENT, read);
		},
		/** End the first run. False when the Mac could not save it. */
		async finish(): Promise<boolean> {
			if (saving) return false;
			saving = true;
			try {
				await sidebarStore.keep();
				await refresh();
				saveError = '';
				return true;
			} catch (err) {
				saveError = String(err);
				return false;
			} finally {
				saving = false;
			}
		}
	};
}
