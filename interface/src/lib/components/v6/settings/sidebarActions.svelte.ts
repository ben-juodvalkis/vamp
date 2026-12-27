/**
 * Setting up the browser's sidebar in Settings (ADR-580): which button's page
 * shows, and what the setup does. Every change goes to `sidebarStore`, which
 * shows it at once and saves it; `note` is the line that says what just
 * happened, and `removed` what Undo would put back.
 *
 * A button's patch is picked in the browser itself, so Settings steps aside
 * for that one tap and comes back on the button's page (`pick`, `back`).
 */
import { browserModeStore } from '$lib/stores/v6/browserModeStore.svelte';
import { browserNavigationStore } from '$lib/stores/v6/browserNavigationStore.svelte';
import { settingsStore } from '$lib/stores/v6/settingsStore.svelte';
import { sidebarStore } from '$lib/stores/v6/sidebarStore.svelte';
import type { AudioSetup, DefaultPatch, SidebarButton, SidebarEdit } from '$lib/types/sidebar';
import { isInside, newAudioButton, newButtonId, newFolderButton, withFolderPatch } from '$lib/utils/sidebarButtons';

/** `at` while the page that adds a button shows. No button's id has a +. */
export const ADD = '+';

class SidebarSetup {
	/** The button whose page shows, `ADD`, or null for the list alone. */
	at = $state<string | null>(null);
	note = $state('');
	removed = $state.raw<{ button: SidebarButton; before: string | null } | null>(null);

	show(at: string | null, note = ''): void {
		this.at = at;
		this.note = note;
		this.removed = null;
	}

	/** Choose the patch this button's tap loads, or one of its folders does, in the browser. */
	pick(id: string, folder: string[] | null = null): void {
		browserModeStore.pickButtonPatch(id, folder);
		settingsStore.stepAside();
	}

	/** Back from the browser to the button's page. */
	back(id: string, note = ''): void {
		settingsStore.comeBack('sidebar');
		this.show(id, note);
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

	/** What letting go on `folder` in the button's slide-out loads; null is the first preset in it. */
	setFolderPatch(id: string, folder: string[], patch: DefaultPatch | null): void {
		const button = sidebarStore.byId(id);
		if (button?.kind === 'folder') this.edit(id, { folderPatches: withFolderPatch(button, folder, patch) });
	}

	/** Change one of the tracks an audio button slides out (ADR-586); one past the last adds it, null takes it off. */
	setChoice(id: string, at: number, set: Partial<AudioSetup> | null): void {
		const button = sidebarStore.byId(id);
		if (button?.kind !== 'audio') return;
		const choices = [...(button.choices ?? [])];
		if (set) choices[at] = { ...(choices[at] ?? { name: 'Audio', input: '', effect: '' }), ...set };
		else choices.splice(at, 1);
		this.edit(id, { choices });
	}

	/** Put the button before `before`, or at the end with null. */
	move(id: string, before: string | null): void {
		sidebarStore.change({ op: 'move', id, before });
		this.show(this.at, 'Moved.');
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

export const sidebarSetup = new SidebarSetup();
