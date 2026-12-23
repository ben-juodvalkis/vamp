/**
 * The sidebar's slide-out (ADR-585): the folders inside a folder button, or an
 * audio button's own list of tracks (ADR-586), as a row of squares beside it
 * while a finger is down on the button. Lifting on a square chooses it; lifting on the button is its tap; anywhere else is
 * nothing. The finger can also slide along the sidebar: the button under it is
 * the one that counts, as if the press had begun there. One finger, one
 * slide-out.
 */
import type { AudioSetup } from '$lib/types/sidebar';

/** One square: a folder, by its path in the button's Place, or one of an audio button's tracks, by its place in the list (ADR-586). */
export interface SlideChoice {
	name: string;
	path: string[];
	/** The patch letting go here loads; none just opens the folder. */
	loads?: string;
	/** An audio track's effect, which is its icon; '' for none. */
	effect?: AudioSetup['effect'];
}

export interface SlideLayout {
	left: number;
	top: number;
	columns: number;
	/** How many squares fit the screen. */
	fits: number;
}

export const SLIDE_TILE = 100;
export const SLIDE_GAP = 6;
const STEP = SLIDE_TILE + SLIDE_GAP;
const MARGIN = 16;
/** How long a finger rests before the row shows, so a quick tap never flashes it. */
export const SLIDE_DELAY_MS = 150;
/** How long a sliding finger is on a button before its folders are read: passing over one costs nothing. */
const READ_DELAY_MS = 50;
/** How far toward the row a finger goes to show it at once. */
const SLIDE_TRAVEL = 8;
/** How far above or below the row a finger may drift and still be on it. */
const DRIFT = 30;
/** How far off its button a finger may lift and still tap it. */
const TAP_SLOP = 12;

type Box = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;
/** A sidebar button and where it is. */
export interface ButtonBox {
	id: string;
	box: Box;
}
/** Where the finger lifted: on a folder of `id`'s, or on `id` itself. */
export interface SlideEnd {
	id: string;
	choice: SlideChoice | null;
}

const within = (box: Box, x: number, y: number, slop = 0) =>
	x >= box.left - slop && x <= box.right + slop && y >= box.top - slop && y <= box.bottom + slop;

/** Squares level with the button, wrapped to the screen's width, moved up where they would leave its foot. */
export function slideLayout(button: Box, count: number, screen: { width: number; height: number }): SlideLayout {
	const left = button.right + SLIDE_GAP;
	const columns = Math.max(1, Math.floor((screen.width - MARGIN - left + SLIDE_GAP) / STEP));
	const maxRows = Math.max(1, Math.floor((screen.height - 2 * MARGIN + SLIDE_GAP) / STEP));
	const rows = Math.min(maxRows, Math.ceil(count / columns));
	const top = Math.max(MARGIN, Math.min(button.top, screen.height - MARGIN - rows * STEP + SLIDE_GAP));
	return { left, top, columns, fits: Math.min(count, rows * columns) };
}

/** The square under a finger, or -1. */
export function slideIndexAt(layout: SlideLayout, x: number, y: number): number {
	const { left, top, columns, fits } = layout;
	const rows = Math.ceil(fits / columns);
	const foot = top + rows * STEP - SLIDE_GAP;
	if (x < left || y < top - DRIFT || y > foot + DRIFT) return -1;
	const column = Math.floor((x - left) / STEP);
	const row = Math.max(0, Math.min(rows - 1, Math.floor((y - top) / STEP)));
	const index = row * columns + column;
	return column < columns && index < fits ? index : -1;
}

export class SlideOut {
	/** The button under the finger. */
	id = $state<string | null>(null);
	choices = $state.raw<readonly SlideChoice[]>([]);
	/** Whether the finger has asked for the row. */
	asked = $state(false);
	/** The square under the finger, or -1. */
	over = $state(-1);
	private box = $state.raw<Box | null>(null);
	private startX = 0;
	private buttons: readonly ButtonBox[] = [];
	private timer: ReturnType<typeof setTimeout> | undefined;
	private reading: ReturnType<typeof setTimeout> | undefined;

	readonly layout = $derived(
		this.asked && this.box && this.choices.length > 0
			? slideLayout(this.box, this.choices.length, { width: window.innerWidth, height: window.innerHeight })
			: null
	);

	/** `entered` hears each button the finger slides onto. */
	constructor(
		private read: (id: string) => Promise<readonly SlideChoice[]>,
		private entered: (id: string) => void = () => {}
	) {}

	/** A finger came down on `id`, one of `buttons`. */
	down(id: string, buttons: readonly ButtonBox[], x: number): void {
		this.close();
		const on = buttons.find((b) => b.id === id);
		if (!on) return;
		this.buttons = buttons;
		this.startX = x;
		this.id = id;
		this.box = on.box;
		this.timer = setTimeout(() => (this.asked = true), SLIDE_DELAY_MS);
		this.readFolders();
	}

	move(x: number, y: number): void {
		if (!this.id) return;
		if (this.box && !within(this.box, x, y)) {
			const on = this.buttons.find((b) => within(b.box, x, y));
			if (on) this.enter(on);
		}
		if (x - this.startX > SLIDE_TRAVEL) this.asked = true;
		this.over = this.layout ? slideIndexAt(this.layout, x, y) : -1;
	}

	/** The finger lifted at a point; null when that chose nothing. */
	up(x: number, y: number): SlideEnd | null {
		this.move(x, y);
		const { id, box, over } = this;
		const choice = over >= 0 ? this.choices[over] : null;
		this.close();
		return id && box && (choice || within(box, x, y, TAP_SLOP)) ? { id, choice } : null;
	}

	close(): void {
		clearTimeout(this.timer);
		clearTimeout(this.reading);
		this.id = null;
		this.box = null;
		this.asked = false;
		this.over = -1;
		this.choices = [];
	}

	private enter({ id, box }: ButtonBox): void {
		clearTimeout(this.reading);
		this.id = id;
		this.box = box;
		this.choices = [];
		this.asked = true;
		this.reading = setTimeout(() => this.readFolders(), READ_DELAY_MS);
		this.entered(id);
	}

	private readFolders(): void {
		const { id, box } = this;
		if (!id) return;
		void this.read(id).then(
			(choices) => {
				// The finger may be on another button by now, or gone.
				if (this.box === box) this.choices = choices;
			},
			() => {}
		);
	}
}
