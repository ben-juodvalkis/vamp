/** Dragging a sidebar button (ADR-579): which touches drag, where it lands, and that the page's own order waits for the release. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DragEndInfo } from '$lib/actions';
import { SidebarDrag } from '$lib/components/v6/settings/sidebarDrag';

const HEIGHT = 50;
let rail: HTMLElement;
let scrolls: boolean;
const tap = vi.fn();
const drop = vi.fn();
let dragging: SidebarDrag;

const node = (id: string) => rail.querySelector<HTMLElement>(`[data-sidebar-button="${id}"]`)!;
/** The buttons as they are drawn, top first. */
const drawn = () => [...rail.children].sort((a, b) => top(a) - top(b)).map((n) => (n as HTMLElement).dataset.sidebarButton).join('');
const top = (n: Element) => (Number((n as HTMLElement).style.order) || [...rail.children].indexOf(n) + 1) * HEIGHT;

const info = (more: object) => ({ pointerType: 'touch', reason: 'up', ...more }) as unknown as DragEndInfo;
/** A finger down on the button (or its grip), moved to `y`; `up` lets go. */
function grab(id: string, { on = node(id), pointerType = 'touch' }: { on?: Element; pointerType?: string } = {}) {
	const options = dragging.options(id);
	const downY = top(node(id)) + 10;
	options.onDown?.(info({ event: { target: on }, pointerType, downY }));
	options.onStart?.(info({ y: downY }));
	return {
		to: (y: number) => options.onMove?.(info({ y })),
		up: (reason = 'up') => options.onEnd?.(info({ reason }))
	};
}

beforeEach(() => {
	document.body.innerHTML = `<div>${['a', 'b', 'c', 'd'].map((id) => `<button data-sidebar-button="${id}"><i data-sidebar-grip></i></button>`).join('')}</div>`;
	rail = document.body.firstElementChild as HTMLElement;
	rail.getBoundingClientRect = () => ({ top: 0, bottom: 1000 }) as DOMRect;
	for (const n of rail.children) n.getBoundingClientRect = () => ({ top: top(n), height: HEIGHT }) as DOMRect;
	scrolls = false;
	tap.mockReset();
	drop.mockReset();
	dragging = new SidebarDrag({ rail: () => rail, scrolls: () => scrolls, tap, drop });
});

describe('a dragged button', () => {
	it('takes the place under the finger while the others move aside, and lands there on release', () => {
		const held = grab('a');
		held.to(top(node('c')) + 30);
		expect(drawn()).toBe('bcad');
		expect([...rail.children].map((n) => (n as HTMLElement).dataset.sidebarButton).join('')).toBe('abcd');
		expect(drop).not.toHaveBeenCalled();
		held.up();
		expect(drop).toHaveBeenCalledExactlyOnceWith('a', 'd');
		expect(drawn()).toBe('abcd');
	});

	it('goes to the end below the last, and to the top above the first', () => {
		const down = grab('b');
		down.to(900);
		down.up();
		const up = grab('d');
		up.to(0);
		up.up();
		expect(drop.mock.calls).toEqual([['b', null], ['d', 'a']]);
	});

	it('back where it was, or taken over by the browser, changes nothing', () => {
		const back = grab('b');
		back.to(500);
		back.to(top(node('a')) + 40);
		back.up();
		const taken = grab('b');
		taken.to(900);
		taken.up('cancel');
		expect(drop).not.toHaveBeenCalled();
		expect(drawn()).toBe('abcd');
	});
});

describe('on a sidebar too long for the screen', () => {
	beforeEach(() => (scrolls = true));

	it('a finger scrolls it, and drags by the grip alone', () => {
		const swipe = grab('a');
		swipe.to(900);
		swipe.up();
		expect(drop).not.toHaveBeenCalled();
		expect(dragging.options('a').touchAction).toBe('pan-y');
		const held = grab('a', { on: node('a').firstElementChild! });
		held.to(900);
		held.up();
		expect(drop).toHaveBeenCalledWith('a', null);
	});

	it('a mouse, which does not scroll by dragging, drags anywhere', () => {
		const held = grab('a', { pointerType: 'mouse' });
		held.to(900);
		held.up();
		expect(drop).toHaveBeenCalledWith('a', null);
	});
});

it('a release without a drag is a tap', () => {
	dragging.options('c').onTap?.(info({}));
	expect(tap).toHaveBeenCalledWith('c');
});
