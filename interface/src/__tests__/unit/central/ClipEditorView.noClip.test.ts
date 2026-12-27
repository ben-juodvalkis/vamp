/**
 * The full-screen note editor on a track with no clip focused: an empty bar
 * whose first step makes the clip, or the clip the track is playing. A Drum
 * Rack's rows are its pads (ADR-587), any other instrument's the key's notes
 * (ADR-588).
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const wire = vi.hoisted(() => [] as string[]);

vi.mock('$lib/api/simpleClient', () => ({
	send: vi.fn(),
	sendClipCreate: vi.fn(() => void wire.push('create')),
	sendClipFocus: vi.fn(() => void wire.push('focus'))
}));

vi.mock('$lib/services/clipRichNotesService', () => ({
	requestRichNotes: vi.fn(() => Promise.resolve([])),
	shouldSuppressReconcile: vi.fn(() => false),
	sendAddNotes: vi.fn(() => {
		wire.push('add');
		return Promise.resolve([7]);
	}),
	sendModifyNotes: vi.fn(),
	sendRemoveNotes: vi.fn()
}));

vi.mock('$lib/services/clipNotesService', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/services/clipNotesService')>()),
	subscribeNotesChanged: vi.fn(() => () => {})
}));

vi.mock('$lib/utils/logger', () => ({
	logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

import { render, cleanup } from '@testing-library/svelte';
import { tick } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { sendClipCreate, sendClipFocus } from '$lib/api/simpleClient';
import { requestRichNotes, sendAddNotes } from '$lib/services/clipRichNotesService';
import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
import { currentInstrumentStore } from '$lib/stores/v6/currentInstrumentStore.svelte';
import { focusedNotesStore } from '$lib/stores/v6/focusedNotesStore.svelte';
import { applyPlayingSlot, __resetPlayingClipsStoreForTests } from '$lib/stores/v6/playingClipsStore.svelte';
import { handleFocusedClipPath, handleRootNoteUpdate, handleScaleNameUpdate } from '$lib/stores/session.svelte';
import { replaceTree, _resetForTests, type TrackRecord } from '$lib/stores/v3/normalized.svelte';
import { setPropertySender } from '$lib/stores/v3/propertySubscriptions.svelte';
import ClipEditorView from '$lib/components/v6/central/views/ClipEditorView.svelte';

setPropertySender(vi.fn());

const TRACK = 'tracks/0';
const RACK = `${TRACK}/devices/0`;
const PADS = Array.from({ length: 24 }, (_, i) => ({ note: 36 + i, name: `Pad ${i + 1}`, className: 'DrumCell', color: null }));
const CENSUS = JSON.stringify({ functions: {}, padClasses: { DrumCell: 24 }, padCount: 24, pads: PADS });

function track(full: boolean): TrackRecord {
	return {
		trackPath: TRACK, name: 'Drums', color: 0xff3636, mute: false, solo: false, arm: false,
		hasMidiInput: true, hasAudioInput: false, hasArrangementClips: false, isFoldable: false,
		foldState: false, groupTrackIndex: -1, role: 'drum',
		devices: new SvelteMap([[RACK, {
			devicePath: RACK, name: 'Drum Rack', className: 'DrumGroupDevice',
			params: new SvelteMap(), properties: new SvelteMap([['vm.members', CENSUS]])
		}]]),
		slots: new SvelteMap(Array.from({ length: 32 }, (_, i) => {
			const slotPath = `${TRACK}/slots/${i}`;
			return [slotPath, full
				? { slotPath, state: 'has_clip', clip: { clipPath: `${slotPath}/clip`, name: '', length: 4, color: 0, pitch: 0, properties: new SvelteMap() } }
				: { slotPath, state: 'empty' }];
		}))
	} as unknown as TrackRecord;
}

function seed({ full = false } = {}) {
	replaceTree(1, [track(full)]);
	selectedTrackStore.handleTrackSelected(0);
	currentInstrumentStore.setInstrument({
		deviceIndex: 0, className: 'DrumGroupDevice', name: 'Drum Rack', type: 'instrument', devicePath: RACK
	}, 'drumrack');
}

function pointer(el: EventTarget, type: string, x: number, y: number) {
	const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
	Object.defineProperty(ev, 'pointerId', { value: 1 });
	el.dispatchEvent(ev);
}

// The gutter is 96 wide and the ruler 22 high; 1600 x 1600 of roll.
async function tapCell(container: HTMLElement, step: number, rowFromTop: number) {
	const x = 96 + step * 100 + 5;
	const y = 22 + rowFromTop * 100 + 50;
	pointer(container.querySelector('.draw-catcher')!, 'pointerdown', x, y);
	pointer(document, 'pointerup', x, y);
	await tick();
}

const names = (c: HTMLElement) => Array.from(c.querySelectorAll('.key-label')).map((e) => e.textContent);
const settle = async () => {
	for (let i = 0; i < 5; i++) await Promise.resolve();
	await tick();
};

function setUp() {
	vi.clearAllMocks();
	vi.mocked(requestRichNotes).mockResolvedValue([]);
	wire.length = 0;
	_resetForTests();
	__resetPlayingClipsStoreForTests();
	focusedNotesStore.clearAll();
	handleFocusedClipPath('');
	vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1696);
	vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(1622);
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
		x: 0, y: 0, top: 0, left: 0, right: 1696, bottom: 1622, width: 1696, height: 1622, toJSON: () => ({})
	} as DOMRect);
}
function tearDown() {
	cleanup();
	vi.restoreAllMocks();
}

describe('ClipEditorView — a Drum Rack track with no clip focused', () => {
	beforeEach(setUp);
	afterEach(tearDown);

	it('makes the clip, writes the step, then focuses it', async () => {
		seed();
		const { container } = render(ClipEditorView);
		await settle();
		expect(container.textContent).toContain('add a step to start one');
		expect(names(container)).toHaveLength(16);

		await tapCell(container, 2, 15); // the bottom row: C1
		expect(sendClipCreate).toHaveBeenCalledWith(expect.stringMatching(/^tracks\/0\/slots\/\d+$/), 4);
		const slot = vi.mocked(sendClipCreate).mock.calls[0][0];
		expect(sendAddNotes).toHaveBeenCalledWith(`${slot}/clip`, [
			expect.objectContaining({ pitch: 36, startBeats: 0.5, durationBeats: 0.25 })
		]);
		expect(sendClipFocus).toHaveBeenCalledWith(slot);
		expect(wire).toEqual(['create', 'add', 'focus']);

		// The next step goes into the same clip, focused by now or not.
		await settle();
		await tapCell(container, 4, 14);
		handleFocusedClipPath(`${slot}/clip`);
		await settle();
		await tapCell(container, 6, 13);
		expect(sendClipCreate).toHaveBeenCalledTimes(1);
		expect(vi.mocked(sendAddNotes).mock.calls.map(([p]) => p)).toEqual(Array(3).fill(`${slot}/clip`));
	});

	it('edits the clip the track is playing, making none', async () => {
		seed();
		applyPlayingSlot({
			trackPath: TRACK, slotIdx: 3, status: 1, isAudioClip: false, filePath: '', lengthBeats: 8,
			loopStartBeats: 0, loopEndBeats: 8, looping: true
		} as never);
		const { container } = render(ClipEditorView);
		await settle();
		expect(requestRichNotes).toHaveBeenCalledWith(`${TRACK}/slots/3/clip`);
		await tapCell(container, 0, 15);
		expect(sendClipCreate).not.toHaveBeenCalled();
		expect(vi.mocked(sendAddNotes).mock.calls[0][0]).toBe(`${TRACK}/slots/3/clip`);
	});

	it('says so when every slot is full', async () => {
		seed({ full: true });
		const { container } = render(ClipEditorView);
		await settle();
		await tapCell(container, 2, 15);
		expect(sendClipCreate).not.toHaveBeenCalled();
		expect(sendAddNotes).not.toHaveBeenCalled();
		expect(container.textContent).toContain('No empty slot');
	});
});

describe('ClipEditorView — a melodic track with no clip focused', () => {
	function seedSynth(role = 'synth') {
		const rec = track(false) as unknown as { role: string; devices: SvelteMap<string, unknown> };
		rec.role = role;
		rec.devices = new SvelteMap([[RACK, {
			devicePath: RACK, name: 'Wavetable', className: 'InstrumentVector',
			params: new SvelteMap(), properties: new SvelteMap()
		}]]);
		replaceTree(1, [rec as unknown as TrackRecord]);
		selectedTrackStore.handleTrackSelected(0);
		currentInstrumentStore.setInstrument({
			deviceIndex: 0, className: 'InstrumentVector', name: 'Wavetable', type: 'instrument', devicePath: RACK
		} as never, 'wavetable' as never);
		handleRootNoteUpdate(2);
		handleScaleNameUpdate('Minor');
	}
	const page = (c: HTMLElement, dir: string) => {
		const b = c.querySelector(`[data-kit-page="${dir}"]`)!;
		pointer(b, 'pointerdown', 0, 0);
		pointer(b, 'pointerup', 0, 0);
	};

	beforeEach(setUp);
	afterEach(tearDown);

	it('has a row for each note of the key, the root at the bottom, and keeps them as it fills', async () => {
		seedSynth();
		const { container } = render(ClipEditorView);
		await settle();
		const dMinor = ['D3', 'E3', 'F3', 'G3', 'A3', 'A#3', 'C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'A#4', 'C5', 'D5', 'E5'];
		expect([...names(container)].sort()).toEqual([...dMinor].sort());

		await tapCell(container, 0, 13); // the third row up: F3
		const slot = vi.mocked(sendClipCreate).mock.calls[0][0];
		expect(vi.mocked(sendAddNotes).mock.calls[0]).toEqual([`${slot}/clip`, [expect.objectContaining({ pitch: 53 })]]);
		expect(names(container)).toHaveLength(16);
		handleFocusedClipPath(`${slot}/clip`);
		await settle();
		expect([...names(container)].sort()).toEqual([...dMinor].sort());
	});

	it('turns the page an octave at a time', async () => {
		seedSynth();
		const { container } = render(ClipEditorView);
		await settle();
		page(container, 'up');
		await tick();
		expect(names(container)).toContain('D4');
		expect(names(container)).not.toContain('C4');
	});

	it('starts lower on the bass rail', async () => {
		seedSynth('bass');
		const { container } = render(ClipEditorView);
		await settle();
		expect(names(container)).toContain('D2');
		expect(names(container)).not.toContain('C2');
	});

	it('follows the key, keeping its place', async () => {
		seedSynth();
		const { container } = render(ClipEditorView);
		await settle();
		handleScaleNameUpdate('Major');
		await settle();
		expect(names(container)).toEqual(expect.arrayContaining(['D3', 'F#3', 'C#4']));
		expect(names(container)).not.toContain('F3');
	});

	it('opens a clip that has notes folded, as before', async () => {
		seedSynth();
		vi.mocked(requestRichNotes).mockResolvedValue([
			{ noteId: 1, pitch: 61, startBeats: 0, durationBeats: 1, velocity: 100, mute: false, probability: 1, velocityDeviation: 0, releaseVelocity: 64 }
		] as never);
		handleFocusedClipPath(`${TRACK}/slots/0/clip`);
		const { container } = render(ClipEditorView);
		await settle();
		expect(names(container)).toEqual(['C#4']);
	});
});
