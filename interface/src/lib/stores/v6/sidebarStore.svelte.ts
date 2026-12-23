/**
 * The sidebar's buttons (ADR-579): the Mac's list (`/api/sidebar`), held here
 * so a tap never waits on the network. A change shows at once and is sent in
 * order, one at a time; one the Mac refuses is taken back and said on the
 * error banner.
 */
import type { DefaultPatch, SidebarAnswer, SidebarButton, SidebarChange } from '$lib/types/sidebar';
import { applySidebarChange, sameFolder } from '$lib/utils/sidebarButtons';
import { logger } from '$lib/utils/logger';
import { v3ErrorBannerStore } from './v3ErrorBannerStore.svelte';

export const SIDEBAR_URL = '/api/sidebar';

class SidebarStore {
	/** Whether the Mac has answered: before it has, an empty list says nothing. */
	loaded = $state(false);
	private confirmed = $state.raw<readonly SidebarButton[]>([]);
	/** Changes shown and not yet answered, oldest first. */
	private pending = $state.raw<readonly SidebarChange[]>([]);
	readonly buttons = $derived(this.pending.reduce(applySidebarChange, this.confirmed));

	private sending = false;
	/** Moves whenever the list may have changed on the Mac: a read begun before is stale. */
	private epoch = 0;

	byId(id: string | null | undefined): SidebarButton | undefined {
		return id ? this.buttons.find((b) => b.id === id) : undefined;
	}

	/** What a tap on this button loads: null for nothing, or a patch whose file is not there. */
	patchOf(id: string | null | undefined): DefaultPatch | null {
		const button = this.byId(id);
		return button?.kind === 'folder' && button.patch && !button.patch.missing ? button.patch : null;
	}

	/** What letting go on this folder of the button's slide-out loads: null just opens it. */
	folderPatchOf(id: string | null | undefined, path: readonly string[]): DefaultPatch | null {
		const button = this.byId(id);
		const patch = button?.kind === 'folder' ? button.folderPatches?.find((f) => sameFolder(f.path, path))?.patch : undefined;
		return patch && !patch.missing ? patch : null;
	}

	/** How many buttons show this folder of Live's (`LibrarySource.key`). */
	usesOf(place: string): number {
		return this.buttons.filter((b) => b.kind === 'folder' && b.place === place).length;
	}

	async refresh(): Promise<void> {
		const epoch = ++this.epoch;
		try {
			const buttons = await this.request();
			if (epoch !== this.epoch) return;
			this.confirmed = buttons;
			this.loaded = true;
		} catch (err) {
			logger.warn('Sidebar: no answer from the Mac', { component: 'sidebarStore', err: String(err) });
		}
	}

	change(change: SidebarChange): void {
		const last = this.pending.at(-1);
		const unsent = this.pending.length > (this.sending ? 1 : 0);
		// Typing a name is a change a letter: those still waiting go as one.
		if (unsent && change.op === 'edit' && last?.op === 'edit' && last.id === change.id) {
			this.pending = [...this.pending.slice(0, -1), { ...last, set: { ...last.set, ...change.set } }];
		} else {
			this.pending = [...this.pending, change];
		}
		void this.send();
	}

	/** Save the list as it stands, which ends the Mac's first run. Throws when the Mac did not. */
	async keep(): Promise<void> {
		await this.put({ op: 'keep' });
	}

	private put(change: SidebarChange): Promise<SidebarButton[]> {
		return this.request({ method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(change) });
	}

	private async send(): Promise<void> {
		if (this.sending) return;
		this.sending = true;
		while (this.pending.length) {
			this.epoch++;
			try {
				this.confirmed = await this.put(this.pending[0]);
				this.loaded = true;
			} catch (err) {
				logger.warn('Sidebar change not saved', { component: 'sidebarStore', err: String(err) });
				v3ErrorBannerStore.show('sidebar-not-saved', '', 'The Mac did not save that change to the sidebar.');
			}
			this.epoch++;
			this.pending = this.pending.slice(1);
		}
		this.sending = false;
	}

	private async request(init: RequestInit = {}): Promise<SidebarButton[]> {
		const res = await fetch(SIDEBAR_URL, { cache: 'no-store', ...init });
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		return ((await res.json()) as SidebarAnswer).buttons;
	}

	_resetForTests(buttons: SidebarButton[] = []): void {
		this.confirmed = buttons;
		this.pending = [];
		this.loaded = buttons.length > 0;
		this.epoch++;
	}
}

export const sidebarStore = new SidebarStore();
