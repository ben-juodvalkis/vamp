/**
 * What the sidebar's setup does (ADR-579), shared by the sidebar itself,
 * where a button is tapped and dragged, and the page beside it. Every change
 * goes to `sidebarStore`, which shows it at once and saves it; `note` is the
 * line that says what just happened, and `removed` what Undo would put back.
 */
import { browserModeStore } from '$lib/stores/v6/browserModeStore.svelte';
import { browserNavigationStore } from '$lib/stores/v6/browserNavigationStore.svelte';
import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';
import type { DefaultPatch, SidebarButton, SidebarEdit } from '$lib/types/sidebar';
import { isInside, newAudioButton, newButtonId, newFolderButton } from '$lib/utils/sidebarButtons';

export class SidebarSetupActions {
	note = $state('');
	removed = $state.raw<{ button: SidebarButton; before: string | null } | null>(null);

	/** Nothing has just happened: setup was closed. */
	forget(): void {
		this.note = '';
		this.removed = null;
	}

	/** A button's page, or with null the page that adds one. */
	show(at: string | null, note = ''): void {
		this.forget();
		this.note = note;
		browserModeStore.openSidebarSetup(at);
	}

	addFolder(source: { key: string; name: string; role: string | null }): void {
		this.add(newFolderButton(newButtonId(), source));
	}

	addAudio(): void {
		this.add(newAudioButton(newButtonId()));
	}

	private add(button: SidebarButton): void {
		sidebarStore.change({ op: 'add', button });
		this.show(button.id, `${button.name} added at the end. Drag it where you want it.`);
	}

	edit(id: string, set: SidebarEdit): void {
		sidebarStore.change({ op: 'edit', id, set });
	}

	/** Open the button in `folder`. A patch from outside it goes: the button would open somewhere else. */
	openIn(id: string, folder: string[]): void {
		const patch = sidebarStore.patchOf(id);
		this.edit(id, patch && !isInside(patch.folder, folder) ? { folder, patch: null } : { folder });
		browserNavigationStore.forgetButton(id);
	}

	setPatch(id: string, patch: DefaultPatch | null): void {
		this.edit(id, { patch });
	}

	/** Put the button before `before`, or at the end with null. */
	move(id: string, before: string | null): void {
		sidebarStore.change({ op: 'move', id, before });
		this.show(id, 'Moved.');
	}

	/** One place up (-1) or down (1). */
	step(id: string, by: -1 | 1): void {
		const ids = sidebarStore.buttons.map((b) => b.id);
		const to = ids.indexOf(id) + by;
		if (to < 0 || to >= ids.length) return;
		this.move(id, ids[by < 0 ? to : to + 1] ?? null);
	}

	remove(id: string): void {
		const at = sidebarStore.buttons.findIndex((b) => b.id === id);
		const button = sidebarStore.buttons[at];
		if (!button) return;
		const before = sidebarStore.buttons[at + 1]?.id ?? null;
		sidebarStore.change({ op: 'remove', id });
		this.show(null, button.kind === 'folder' ? `${button.name} removed. Its folder in Live is untouched.` : `${button.name} removed.`);
		this.removed = { button, before };
	}

	undo(): void {
		if (!this.removed) return;
		const { button, before } = this.removed;
		sidebarStore.change({ op: 'add', button, before });
		this.show(button.id, 'Put back.');
	}
}
