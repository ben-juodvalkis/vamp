/**
 * The sidebar's slide-out (ADR-585): the folders inside a folder button, as a
 * row of squares beside it while a finger is down on the button. Lifting on a
 * square opens that folder; lifting on the button is its tap; anywhere else is
 * nothing. One finger, one slide-out.
 */

/** A folder on offer: its name, and its path in the button's Place. */
export interface SlideChoice {
	name: string;
	path: string[];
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
/** How far toward the row a finger goes to show it at once. */
const SLIDE_TRAVEL = 8;
/** How far above or below the row a finger may drift and still be on it. */
const DRIFT = 30;
/** How far off its button a finger may lift and still tap it. */
const TAP_SLOP = 12;

type Box = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;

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
	private asked = $state(false);
	/** The square under the finger, or -1. */
	over = $state(-1);
	private box = $state.raw<Box | null>(null);
	private startX = 0;
	private timer: ReturnType<typeof setTimeout> | undefined;

	readonly layout = $derived(
		this.asked && this.box && this.choices.length > 0
			? slideLayout(this.box, this.choices.length, { width: window.innerWidth, height: window.innerHeight })
			: null
	);

	constructor(private read: (id: string) => Promise<readonly SlideChoice[]>) {}

	down(id: string, box: Box, x: number): void {
		this.close();
		this.id = id;
		this.box = box;
		this.startX = x;
		this.timer = setTimeout(() => (this.asked = true), SLIDE_DELAY_MS);
		void this.read(id).then(
			(choices) => {
				// The finger may be on another button by now, or gone.
				if (this.box === box) this.choices = choices;
			},
			() => {}
		);
	}

	move(x: number, y: number): void {
		if (!this.id) return;
		if (x - this.startX > SLIDE_TRAVEL) this.asked = true;
		this.over = this.layout ? slideIndexAt(this.layout, x, y) : -1;
	}

	/** The finger lifted at a point: the folder it chose, `'tap'` for the button itself, or null. */
	up(x: number, y: number): SlideChoice | 'tap' | null {
		this.move(x, y);
		const { box } = this;
		const chosen = this.over >= 0 ? this.choices[this.over] : null;
		this.close();
		if (chosen) return chosen;
		const onButton =
			!!box && x >= box.left - TAP_SLOP && x <= box.right + TAP_SLOP && y >= box.top - TAP_SLOP && y <= box.bottom + TAP_SLOP;
		return onButton ? 'tap' : null;
	}

	close(): void {
		clearTimeout(this.timer);
		this.id = null;
		this.box = null;
		this.asked = false;
		this.over = -1;
		this.choices = [];
	}
}
