/**
 * The sounds a tap on a Place's rail button loads (ADR-577): the ones starred
 * on its tiles, in the order they were starred, else the last one loaded from
 * it. The stars are the Mac's (`/api/quick-sounds`), held here so a tap never
 * waits on the network; the last sound is Recent's.
 */
import type { Preset } from '$lib/services/adapters/browserAdapter';
import { recentInstrumentsStore } from './recentInstrumentsStore.svelte';
import type { QuickSound, QuickSounds } from '$lib/types/quickSounds';
import { logger } from '$lib/utils/logger';

export const QUICK_SOUNDS_URL = '/api/quick-sounds';

/** A catalog item as it is starred: without its thumbnail, tags and the rest. */
function asSound(p: Preset): QuickSound {
	const { name, path, fullPath, type, kind, plugin, vendorColor, role, source, placePath } = p;
	return { name, path, fullPath, type, kind, plugin, vendorColor, role, source, placePath };
}

class QuickSoundsStore {
	private _places = $state.raw<QuickSounds>({});
	/** The newest request: an older one's answer is from before it. */
	private newest = 0;

	/** What a tap on this Place's button chooses from; empty when it has nothing to load. */
	sounds(place: string): Preset[] {
		const starred = this._places[place] ?? [];
		if (starred.length) return starred;
		const last = recentInstrumentsStore.lastFrom(place);
		return last ? [last] : [];
	}

	/** A sound's spot among its Place's stars, from 0; -1 when it has none. */
	starIndex(place: string, preset: Preset): number {
		return (this._places[place] ?? []).findIndex((s) => s.fullPath === preset.fullPath);
	}

	starCount(place: string): number {
		return this._places[place]?.length ?? 0;
	}

	async refresh(fetchFn: typeof fetch = fetch): Promise<void> {
		try {
			await this.request(fetchFn);
		} catch (err) {
			logger.warn('Quick sounds: no list from the Mac', { component: 'quickSoundsStore', err: String(err) });
		}
	}

	/**
	 * Star a sound (last on its Place's list), or take its star off. Shown at
	 * once; rejects, with the star put back as it was, when the Mac did not
	 * save it.
	 */
	async toggle(place: string, preset: Preset, fetchFn: typeof fetch = fetch): Promise<void> {
		const before = this._places;
		const list = before[place] ?? [];
		const at = this.starIndex(place, preset);
		const sound = asSound(preset);
		this._places = { ...before, [place]: at < 0 ? [...list, sound] : list.filter((_, i) => i !== at) };
		const optimistic = this._places;
		try {
			await this.request(fetchFn, {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ place, sound, starred: at < 0 })
			});
		} catch (err) {
			if (this._places === optimistic) this._places = before;
			throw err;
		}
	}

	private async request(fetchFn: typeof fetch, init: RequestInit = {}): Promise<void> {
		const mine = ++this.newest;
		const res = await fetchFn(QUICK_SOUNDS_URL, { cache: 'no-store', ...init });
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const { places } = (await res.json()) as { places: QuickSounds };
		if (mine === this.newest) this._places = places;
	}

	_resetForTests(places: QuickSounds = {}): void {
		this._places = places;
		this.newest++;
	}
}

export const quickSoundsStore = new QuickSoundsStore();
