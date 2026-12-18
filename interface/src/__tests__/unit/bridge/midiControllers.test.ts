/**
 * The owner's Ableton Move, read by the bridge (ADR-537), which replaced the
 * standalone Max patch: the track-volume and TotalMix knobs.
 * The pedals are `pedals.test.ts` (ADR-538).
 *
 * Targets `interface/bridge/handlers/midiControllers.js` with plain byte
 * arrays; no CoreMIDI.
 */

import { describe, it, expect, beforeEach } from 'vitest';

import * as mod from '../../../../bridge/handlers/midiControllers.js';
import constants from '../../../../../config/constants.json';

type Sent = { address: string; args: Array<{ type: string; value: number }> };
type Controllers = {
	handleMidi: (port: string, bytes: number[]) => void;
};
const { createMidiControllers } = mod as unknown as {
	createMidiControllers: (deps: Record<string, unknown>) => Controllers;
};

const MOVE = 'Ableton Move Live Port';
const OTHER = 'USB MIDI Device';

const noteOn = (note: number, vel = 100) => [0x90, note, vel];
const noteOff = (note: number) => [0x80, note, 0];
const cc = (num: number, value: number, channel = 1) => [0xb0 + channel - 1, num, value];

let sent: Sent[];
let levels: Record<string, number>;
let written: Array<[string, number]>;

function make(extra: Record<string, unknown> = {}) {
	return createMidiControllers({
		config: constants.midiControllers,
		sendToSurface: (msg: Sent) => sent.push(msg),
		getTotalMixLevel: (ch: string) => levels[ch],
		writeTotalMix: (ch: string, db: number) => {
			written.push([ch, db]);
			levels[ch] = db;
		},
		...extra
	});
}

const addresses = () => sent.map((m) => [m.address, ...m.args.map((a) => a.value)]);

beforeEach(() => {
	sent = [];
	levels = {};
	written = [];
});

describe('the config the bridge reads', () => {
	it('names the Move port the handler listens to', () => {
		expect(constants.midiControllers.move.portName).toBe(MOVE);
	});
});

describe('Move pads (the pad hold was cut, ADR-566)', () => {
	it('sends nothing for a pad, however long it is held', () => {
		const c = make();
		c.handleMidi(MOVE, noteOn(70));
		c.handleMidi(MOVE, noteOff(70));
		c.handleMidi(OTHER, noteOn(70));
		expect(sent).toEqual([]);
	});
});

describe('Move knobs', () => {
	it('sends CC 71 raw to the selected track volume, on channel 1 only', () => {
		const c = make();
		c.handleMidi(MOVE, cc(71, 1));
		c.handleMidi(MOVE, cc(71, 127));
		c.handleMidi(MOVE, cc(71, 1, 2));
		expect(addresses()).toEqual([
			['/looping/v3/selected_track/volume_relative', 1],
			['/looping/v3/selected_track/volume_relative', 127]
		]);
	});

	it('no longer sends CC 72 anywhere (the drum-chain knob was cut)', () => {
		const c = make();
		c.handleMidi(MOVE, cc(72, 1));
		expect(sent).toEqual([]);
	});

	it('nudges each TotalMix channel 0.1 dB per click from its known level', () => {
		const c = make();
		levels = { room: -20, playback: -10, click: -15, phones: 0 };
		c.handleMidi(MOVE, cc(75, 1));
		c.handleMidi(MOVE, cc(76, 127));
		c.handleMidi(MOVE, cc(77, 1));
		c.handleMidi(MOVE, cc(78, 127));
		expect(written).toEqual([['room', -19.9], ['playback', -10.1], ['click', -14.9], ['phones', -0.1]]);
	});

	it('counts a fast turn as several clicks, as the Move sends it', () => {
		const c = make();
		levels = { click: -15, phones: -10 };
		c.handleMidi(MOVE, cc(77, 3));
		c.handleMidi(MOVE, cc(78, 126));
		expect(written).toEqual([['click', -14.7], ['phones', -10.2]]);
	});

	it('does not drift over many clicks', () => {
		const c = make();
		levels = { click: -15 };
		for (let i = 0; i < 100; i++) c.handleMidi(MOVE, cc(77, 1));
		expect(levels.click).toBe(-5);
	});

	it('leaves a channel with no known level alone, and ignores other values', () => {
		const c = make();
		c.handleMidi(MOVE, cc(77, 1));
		levels = { click: -15 };
		c.handleMidi(MOVE, cc(77, 64));
		expect(written).toEqual([]);
	});

	it('does nothing for the TotalMix knobs while TotalMix is off', () => {
		const c = make({ getTotalMixLevel: null, writeTotalMix: null });
		c.handleMidi(MOVE, cc(77, 1));
		expect(sent).toEqual([]);
	});
});
