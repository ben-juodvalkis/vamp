/**
 * What the player has set for the sidebar's buttons: each Place's default
 * patch (ADR-577) and each audio button's input (ADR-578). The Mac's
 * (`/api/sidebar`), held here so a tap never waits on the network.
 */
import type { Preset } from '$lib/services/adapters/browserAdapter';
import type { AudioButton, DefaultPatch, SidebarSettings } from '$lib/types/sidebar';
import { logger } from '$lib/utils/logger';

export const SIDEBAR_URL = '/api/sidebar';

class SidebarStore {
	private settings = $state.raw<SidebarSettings>({ defaults: {}, inputs: {} });
	/** The newest request: an older one's answer is from before it. */
	private newest = 0;

	/** A Place's default patch by its rail id, or null. */
	defaultOf(place: string): DefaultPatch | null {
		return this.settings.defaults[place] ?? null;
	}

	/** The input an audio button's tracks record; '' leaves Live's own default. */
	inputOf(button: AudioButton): string {
		return this.settings.inputs[button] ?? '';
	}

	async refresh(fetchFn: typeof fetch = fetch): Promise<void> {
		try {
			await this.request(fetchFn);
		} catch (err) {
			logger.warn('Sidebar settings: no answer from the Mac', { component: 'sidebarStore', err: String(err) });
		}
	}

	/** Set a Place's default to `preset`, picked in `folder`; null takes it off. */
	setDefault(place: string, preset: Preset | null, folder: string[] = [], fetchFn: typeof fetch = fetch): Promise<void> {
		const defaults = { ...this.settings.defaults };
		delete defaults[place];
		let patch: DefaultPatch | null = null;
		if (preset) {
			const { name, path, fullPath, type, kind, plugin, vendorColor, role, source, placePath } = preset;
			patch = { name, path, fullPath, type, kind, plugin, vendorColor, role, source, placePath, folder };
			defaults[place] = patch;
		}
		return this.change({ ...this.settings, defaults }, { place, patch }, fetchFn);
	}

	/** Set an audio button's input; '' goes back to Live's own default. */
	setInput(button: AudioButton, input: string, fetchFn: typeof fetch = fetch): Promise<void> {
		const inputs = { ...this.settings.inputs };
		delete inputs[button];
		if (input) inputs[button] = input;
		return this.change({ ...this.settings, inputs }, { button, input: input || null }, fetchFn);
	}

	/** Shown at once; rejects, put back as it was, when the Mac did not save it. */
	private async change(next: SidebarSettings, body: object, fetchFn: typeof fetch): Promise<void> {
		const before = this.settings;
		this.settings = next;
		try {
			await this.request(fetchFn, {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body)
			});
		} catch (err) {
			if (this.settings === next) this.settings = before;
			throw err;
		}
	}

	private async request(fetchFn: typeof fetch, init: RequestInit = {}): Promise<void> {
		const mine = ++this.newest;
		const res = await fetchFn(SIDEBAR_URL, { cache: 'no-store', ...init });
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const settings = (await res.json()) as SidebarSettings;
		if (mine === this.newest) this.settings = settings;
	}

	_resetForTests(settings: Partial<SidebarSettings> = {}): void {
		this.settings = { defaults: {}, inputs: {}, ...settings };
		this.newest++;
	}
}

export const sidebarStore = new SidebarStore();
