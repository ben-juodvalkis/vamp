/**
 * trackHoldScope — which track strips are held right now, so the FX grid
 * and the effect views can edit a track without selecting it.
 *
 * A finger resting on a strip past the long-press threshold holds that
 * track. While any strip is held the FX grid is the held track's: a tile
 * reads that track's device, a drag moves it, a touch on a ghost tile
 * loads the effect onto that track. Live's selection never moves, so
 * nothing else that follows the selected track (the clip, the instrument
 * view, the Move's knobs) changes under the hand.
 *
 * SEVERAL HELD TRACKS. The FIRST one pressed is the primary: the grid
 * shows its devices and a control writes its value absolutely. Every other
 * held track that has the same device moves by the same delta, as a
 * fraction of the parameter's range, from its own value — their
 * differences survive, the drum-pad rule (`drumPadScope`) applied to
 * tracks. A track without that device is skipped. A ghost tile's load
 * goes onto every held track that lacks the effect.
 *
 * HOLD SCOPES, LIFT RETURNS, with the drum-pad gesture pin: a hold lifted
 * while another finger is mid-edit keeps the scope until that finger
 * lifts too, so a drag never changes target halfway through.
 *
 * A HOLD NEVER OUTLIVES ITS FINGER. Everything else loads onto the
 * selected track, so a hold that sticks sends every effect to the wrong
 * track until the page reloads (2026-12-04, then again: a strip's own
 * release never arrived). So the store lets go by itself, whatever the
 * strip does: the pointer's up or cancel on the window releases its hold;
 * the last finger leaving the glass, the page hidden or the window blurred
 * drops every hold; a held track no longer in the set holds nothing.
 *
 * View state, deliberately not on the surface: each client keeps its own.
 */

import { SvelteMap } from 'svelte/reactivity';
import { selectedTrackStore, type SlotKey } from '$lib/stores/v6/selectedTrackStore.svelte';
import { v3Store, type DeviceRecord } from '$lib/stores/v3/normalized.svelte';
import { trackOfDevicePath } from '$lib/utils/trackScopePaths';
import { isNameKeyedClass } from '$lib/utils/deviceSlotMatch';

// pointer id → held track path. Insertion order is press order.
const holds = new SvelteMap<number, string>();
// Every pointer down on the glass (window listeners at the foot of this
// file). A pointer that is not in `holds` is an editing finger.
const glassPointers = new Set<number>();
// The scope a lifted hold left behind for an edit still in flight.
let pinned = $state<string[] | null>(null);
// `${paramPath}` → the value we last wrote a follower, so a multi-track
// delta is measured against our own writes, not an echo still in flight.
const followerLocal = new Map<string, number>();

/** Tracks with a finger on them, in press order, each once. */
function pressedTracks(): string[] {
	const out: string[] = [];
	for (const path of holds.values()) if (!out.includes(path)) out.push(path);
	return out;
}

/**
 * Every held track, primary first: the pressed ones, else the pinned ones.
 * Only tracks the set still has: a hold left over from a track that was
 * deleted, or from the set before this one, scopes nothing.
 */
function heldTracks(): string[] {
	const pressed = pressedTracks();
	const tracks = pressed.length ? pressed : (pinned ?? []);
	return tracks.filter((path) => v3Store.tracks.has(path));
}

/** Drop every hold, pin and finger: nothing is on the glass. */
function releaseAll(): void {
	holds.clear();
	glassPointers.clear();
	followerLocal.clear();
	pinned = null;
}

/**
 * The FX-grid slot-table key for a track: `''` for the selected track
 * (its own table, exactly as with no hold), else the track path.
 */
export function slotKeyForTrack(trackPath: string): string {
	return trackPath === selectedTrackStore.selectedTrackPath ? '' : trackPath;
}

function editingPointerDown(exclude: number): boolean {
	for (const id of glassPointers) {
		if (id === exclude || holds.has(id)) continue;
		return true;
	}
	return false;
}

function anyEditingPointer(): boolean {
	for (const id of glassPointers) if (!holds.has(id)) return true;
	return false;
}

function dropPin(): void {
	if (pinned === null) return;
	pinned = null;
	if (holds.size === 0) followerLocal.clear();
}

/**
 * The same device on another track, the way a tile finds it: the same
 * type, and the same name only where the type cannot tell (a rack, a Max
 * device, a plug-in — `utils/deviceSlotMatch`); first match.
 */
function twinOn(trackPath: string, device: DeviceRecord): DeviceRecord | null {
	const track = v3Store.tracks.get(trackPath);
	if (!track) return null;
	for (const d of track.devices.values()) {
		if (d.className !== device.className) continue;
		if (!isNameKeyedClass(d.className) || d.name === device.name) return d;
	}
	return null;
}

export const trackHoldScope = {
	press(trackPath: string, pointerId: number): void {
		pinned = null;
		holds.set(pointerId, trackPath);
	},

	release(pointerId: number): void {
		if (!holds.has(pointerId)) return;
		const before = heldTracks();
		holds.delete(pointerId);
		if (holds.size === 0 && pinned === null && editingPointerDown(pointerId)) {
			pinned = before;
		}
		if (holds.size === 0 && pinned === null) followerLocal.clear();
	},

	/**
	 * A ghost tile's load, fanned out: every other held track that has no
	 * such effect (its slot a ghost) loads it too.
	 */
	loadOnFollowers(slotKey: SlotKey): void {
		for (const key of this.followerKeys()) {
			if (selectedTrackStore.getFxGridSlot(slotKey, key).state === 'ghost') {
				selectedTrackStore.loadFxGridDevice(slotKey, key);
			}
		}
	},

	/** A pre-load value, mirrored into every follower whose copy is still on its way. */
	storePendingOnFollowers(slotKey: SlotKey, paramIndex: number, value: number): void {
		for (const key of this.followerKeys()) {
			const state = selectedTrackStore.getFxGridSlot(slotKey, key).state;
			if (state === 'ghost' || state === 'loading') {
				selectedTrackStore.storePendingParam(slotKey, paramIndex, value, key);
			}
		}
	},

	/** Every held track, primary (first pressed) first. */
	heldTracks,

	/** True while a finger (or a pin) holds a strip. */
	get active(): boolean {
		return heldTracks().length > 0;
	},

	/** The primary held track, or null. */
	get primary(): string | null {
		return heldTracks()[0] ?? null;
	},

	/**
	 * The slot-table key the FX grid and the effect views resolve against
	 * while a strip is held, or `''` (the selected track) with none — also
	 * `''` when the held primary IS the selected track.
	 */
	scopeKey(): string {
		const primary = heldTracks()[0];
		return primary ? slotKeyForTrack(primary) : '';
	},

	/** The other held tracks' slot keys — where a load and a delta fan out to. */
	followerKeys(): string[] {
		return heldTracks().slice(1).map(slotKeyForTrack);
	},

	isHeld(trackPath: string): boolean {
		return heldTracks().includes(trackPath);
	},

	/**
	 * Fan a write on the primary out to the other held tracks. `prev` is
	 * the primary's value before the write. Each follower with the same
	 * device moves by the same fraction of the parameter's range from its
	 * own value, clamped. Returns the follower paths written.
	 */
	fanOut(
		device: DeviceRecord,
		paramIndex: number,
		prev: number | undefined,
		next: number,
		write: (paramPath: string, value: number) => void
	): string[] {
		const tracks = heldTracks();
		if (tracks.length < 2 || prev === undefined) return [];
		if (trackOfDevicePath(device.devicePath) !== tracks[0]) return [];
		const primaryParam = v3Store.param(`${device.devicePath}/params/${paramIndex}`);
		const span = primaryParam ? primaryParam.max - primaryParam.min : 0;
		if (!(span > 0)) return [];
		const fraction = (next - prev) / span;
		const written: string[] = [];
		for (const trackPath of tracks.slice(1)) {
			const twin = twinOn(trackPath, device);
			if (!twin) continue;
			const path = `${twin.devicePath}/params/${paramIndex}`;
			const param = v3Store.param(path);
			if (!param) continue;
			const base = followerLocal.get(path) ?? selectedTrackStore.paramValueArmed(path) ?? param.value;
			const value = Math.min(param.max, Math.max(param.min, base + fraction * (param.max - param.min)));
			followerLocal.set(path, value);
			write(path, value);
			written.push(path);
		}
		return written;
	},

	pointerDown(pointerId: number): void {
		glassPointers.add(pointerId);
	},

	/**
	 * A finger left the glass. Its hold ends here, whether or not the
	 * strip ever reports the release (the pin rule still applies: a hold
	 * lifted mid-edit keeps its scope until the editing finger lifts).
	 */
	pointerUp(pointerId: number): void {
		this.release(pointerId);
		glassPointers.delete(pointerId);
		if (!anyEditingPointer()) dropPin();
	},

	/** No finger is on the glass any more, or the page lost focus: nothing is held. */
	releaseAll,

	clearPointers(): void {
		releaseAll();
	},

	/** Drop every hold and pin (tests, teardown). */
	clear(): void {
		releaseAll();
	}
};

if (typeof window !== 'undefined') {
	// Capture phase, as drumPadScope does: a down is counted before any
	// component sees it, and an up before a handler that might stop it.
	window.addEventListener('pointerdown', (e) => trackHoldScope.pointerDown(e.pointerId), true);
	window.addEventListener('pointerup', (e) => trackHoldScope.pointerUp(e.pointerId), true);
	window.addEventListener('pointercancel', (e) => trackHoldScope.pointerUp(e.pointerId), true);
	window.addEventListener('blur', () => trackHoldScope.releaseAll());
	// The touch list is the glass itself: no touches left means no finger
	// can be holding anything, even if a pointer's own up went missing.
	const lastFinger = (e: TouchEvent) => {
		if (e.touches.length === 0) trackHoldScope.releaseAll();
	};
	window.addEventListener('touchend', lastFinger, true);
	window.addEventListener('touchcancel', lastFinger, true);
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState === 'hidden') trackHoldScope.releaseAll();
	});
}
