/**
 * Dragging a sidebar button to another place (ADR-579), on `use:drag`.
 *
 * The buttons move by flex `order` and the held one by a transform, so the
 * touched element never leaves the page: iOS drops a touch whose element is
 * moved in the DOM. The list itself changes once, on release.
 *
 * A sidebar too long for the screen scrolls under a finger, so there a touch
 * drags by the grip alone; a mouse can always drag, and a button held near an
 * end scrolls toward it.
 */
import type { DragInfo, DragOptions } from '$lib/actions';

/** How near an end a held button scrolls the sidebar, and how far each frame. */
const EDGE_PX = 30;
const EDGE_STEP_PX = 8;

const BUTTON = '[data-sidebar-button]';
const idOf = (node: HTMLElement) => node.dataset.sidebarButton!;

export interface SidebarDragHost {
	rail(): HTMLElement | null;
	/** Whether the sidebar is longer than the screen. */
	scrolls(): boolean;
	/** A release without a drag. */
	tap(id: string): void;
	/** Let go in front of `before`, or at the end with null. */
	drop(id: string, before: string | null): void;
}

export class SidebarDrag {
	private node: HTMLElement | null = null;
	/** From the button's top edge to the finger. */
	private grab = 0;
	private y = 0;
	private order: string[] = [];
	private frame = 0;

	constructor(private host: SidebarDragHost) {}

	/** What a button's `use:drag` takes. */
	options(id: string): DragOptions {
		return {
			commit: 'y',
			touchAction: this.host.scrolls() ? 'pan-y' : 'none',
			onDown: (info) => this.down(info),
			onTap: () => this.host.tap(id),
			onStart: (info) => this.start(info),
			onMove: (info) => this.move(info),
			onEnd: (info) => this.end(id, info.reason === 'up')
		};
	}

	private down({ event, pointerType, downY }: DragInfo): void {
		const at = event?.target as HTMLElement | null;
		const node = at?.closest<HTMLElement>(BUTTON) ?? null;
		const mayDrag = !this.host.scrolls() || pointerType === 'mouse' || !!at?.closest('[data-sidebar-grip]');
		this.node = mayDrag ? node : null;
		if (node) this.grab = downY - node.getBoundingClientRect().top;
	}

	private start({ y }: DragInfo): void {
		if (!this.node) return;
		this.node.classList.add('is-dragged');
		this.y = y;
		const follow = () => {
			this.scrollAtEnds();
			this.place();
			this.frame = requestAnimationFrame(follow);
		};
		follow();
	}

	private move({ y }: DragInfo): void {
		this.y = y;
		if (this.node) this.place();
	}

	private nodes(): HTMLElement[] {
		return [...(this.host.rail()?.querySelectorAll<HTMLElement>(BUTTON) ?? [])];
	}

	private scrollAtEnds(): void {
		const rail = this.host.rail();
		if (!rail) return;
		const { top, bottom } = rail.getBoundingClientRect();
		if (this.y < top + EDGE_PX) rail.scrollTop -= EDGE_STEP_PX;
		else if (this.y > bottom - EDGE_PX) rail.scrollTop += EDGE_STEP_PX;
	}

	/** Give the held button the place its finger is over, and the others the rest. */
	private place(): void {
		const held = this.node!;
		const nodes = this.nodes();
		const rest = nodes.filter((n) => n !== held).sort((a, b) => Number(a.style.order) - Number(b.style.order));
		const below = rest.findIndex((n) => {
			const { top, height } = n.getBoundingClientRect();
			return this.y < top + height / 2;
		});
		rest.splice(below < 0 ? rest.length : below, 0, held);
		rest.forEach((n, i) => (n.style.order = String(i + 1)));
		this.order = rest.map(idOf);
		held.style.transform = 'none';
		held.style.transform = `translateY(${this.y - this.grab - held.getBoundingClientRect().top}px)`;
	}

	private end(id: string, dropped: boolean): void {
		if (!this.node) return;
		cancelAnimationFrame(this.frame);
		const nodes = this.nodes();
		const moved = nodes.some((n, i) => idOf(n) !== this.order[i]);
		const before = this.order[this.order.indexOf(id) + 1] ?? null;
		for (const n of [...nodes, this.node]) n.style.order = n.style.transform = '';
		this.node.classList.remove('is-dragged');
		this.node = null;
		if (dropped && moved) this.host.drop(id, before);
	}
}
