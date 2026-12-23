/**
 * instrumentTrackColors.test.ts — when a track is coloured by its
 * instrument (ADR-545): a load from the app, a change of instrument type,
 * a new track holding one; never the set as it opens.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('$lib/api/simpleClient', () => ({ send: vi.fn() }));

import { flushSync } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { mountRune } from '../../helpers/runeHarness.svelte';
import { ampOf, instrumentColorPass, useInstrumentTrackColors } from '$lib/components/v6/tracks/composables/useInstrumentTrackColors.svelte';
import { applyAutoColorOnPrepareAck, colorForInstrument, takePendingInstrumentColor, type TrackSound } from '$lib/services/trackColoring';
import type { DeviceRecord, TrackRecord } from '$lib/stores/v3/normalized.svelte';
import { v3Store } from '$lib/stores/v3/normalized.svelte';

type Row = readonly [string, TrackSound | null];

describe('instrumentColorPass', () => {
	let seen: Map<string, TrackSound | null>;
	beforeEach(() => {
		seen = new Map();
		for (const path of ['tracks/0', 'tracks/1', 'tracks/2']) takePendingInstrumentColor(path);
	});

	it('colours nothing on the first tree: opening a set is the baseline', () => {
		const rows: Row[] = [['tracks/0', 'drift'], ['tracks/1', 'drumrack']];
		expect(instrumentColorPass(seen, rows, false)).toEqual([]);
	});

	it('colours a track whose instrument type changed', () => {
		instrumentColorPass(seen, [['tracks/0', 'drift'], ['tracks/1', 'drumrack']], false);
		expect(instrumentColorPass(seen, [['tracks/0', 'meld'], ['tracks/1', 'drumrack']], true)).toEqual(['tracks/0']);
	});

	it('colours a track the app loaded onto, even when the type stayed', () => {
		instrumentColorPass(seen, [['tracks/0', 'drift']], false);
		applyAutoColorOnPrepareAck({ trackPath: 'tracks/0', presetPath: 'x.adv' });
		expect(instrumentColorPass(seen, [['tracks/0', 'drift']], true)).toEqual(['tracks/0']);
		// Once: the mark is spent.
		expect(instrumentColorPass(seen, [['tracks/0', 'drift']], true)).toEqual([]);
	});

	it('keeps a load pending until the track holds an instrument', () => {
		instrumentColorPass(seen, [['tracks/2', null]], false);
		applyAutoColorOnPrepareAck({ trackPath: 'tracks/2', presetPath: 'x.adv' });
		expect(instrumentColorPass(seen, [['tracks/2', null]], true)).toEqual([]);
		expect(instrumentColorPass(seen, [['tracks/2', 'collision']], true)).toEqual(['tracks/2']);
	});

	it('colours a new track that arrives holding an instrument', () => {
		instrumentColorPass(seen, [['tracks/0', 'drift']], false);
		expect(instrumentColorPass(seen, [['tracks/0', 'drift'], ['tracks/1', 'operator']], true)).toEqual(['tracks/1']);
	});

	it('leaves a track that lost its instrument alone', () => {
		instrumentColorPass(seen, [['tracks/0', 'drift']], false);
		expect(instrumentColorPass(seen, [['tracks/0', null]], true)).toEqual([]);
	});
});

describe('an amp colours a track with no instrument (ADR-583)', () => {
	const holding = (name: string, chain?: number) => {
		const devicePath = 'tracks/0/devices/0';
		const params = new Map(chain === undefined ? [] : [[`${devicePath}/params/9`, { value: chain }]]);
		const device = { devicePath, name, className: 'AudioEffectGroupDevice', params } as unknown as DeviceRecord;
		v3Store.tracks.set('tracks/0', { devices: new Map([[devicePath, device]]) } as unknown as TrackRecord);
		return ampOf('tracks/0');
	};

	it('reads the Guitar/Bass switch, and the older racks by name', () => {
		expect(holding('GuitarBass', 0)).toBe('amp:guitar');
		expect(holding('GuitarBass', 127)).toBe('amp:bass');
		expect(holding('Guitar')).toBe('amp:guitar');
		expect(holding('Bass Amp')).toBe('amp:bass');
		expect(holding('Audio Effect Rack', 127)).toBeNull();
		v3Store.tracks.delete('tracks/0');
	});

	it('recolours on a switch and on a rack landing, never as the set opens', () => {
		const seen = new Map<string, TrackSound | null>();
		expect(instrumentColorPass(seen, [['tracks/0', 'amp:guitar'], ['tracks/1', null]], false)).toEqual([]);
		expect(instrumentColorPass(seen, [['tracks/0', 'amp:bass'], ['tracks/1', 'amp:guitar']], true)).toEqual(['tracks/0', 'tracks/1']);
		expect(colorForInstrument('amp:guitar')).toBe(0xffa529);
		expect(colorForInstrument('amp:bass')).toBe(0x886ce4);
	});
});

describe("an audio track's name follows its amp (ADR-583)", () => {
	const PATH = 'tracks/0';
	const RACK = `${PATH}/devices/0`;
	const put = (name: string, chain: number | null, midi = false) => {
		const params = new SvelteMap([[`${RACK}/params/9`, { value: chain }]]);
		const rack = { devicePath: RACK, name: 'GuitarBass', className: 'AudioEffectGroupDevice', type: 'audio_effect', params };
		v3Store.tracks.set(PATH, {
			trackPath: PATH, name, hasAudioInput: !midi, hasMidiInput: midi, isFoldable: false,
			devices: new SvelteMap(chain === null ? [] : [[RACK, rack]]), slots: new SvelteMap()
		} as unknown as TrackRecord);
		flushSync();
	};
	const name = () => v3Store.tracks.get(PATH)?.name;
	let stop: () => void;
	beforeEach(() => {
		v3Store.tracks.delete(PATH);
		stop = mountRune(() => useInstrumentTrackColors()).stop;
		return () => {
			stop();
			v3Store.tracks.delete(PATH);
		};
	});

	it('is Bass on the bass and Guitar back on the guitar, a typed name included', () => {
		put('Strat', 0);
		expect(name()).toBe('Strat');
		put('Strat', 127);
		expect(name()).toBe('Bass');
		put('Bass', 0);
		expect(name()).toBe('Guitar');
	});

	it('leaves a MIDI track, and a set as it opens, alone', () => {
		put('Keys', 0, true);
		put('Keys', 127, true);
		expect(name()).toBe('Keys');
	});

	it('keeps the name of another amp track that slides into the place', () => {
		put('Strat', 0);
		put('P-Bass', 127);
		expect(name()).toBe('P-Bass');
	});

	it('is Bass when the rack lands on the bass after the load named it Guitar', () => {
		put('Guitar', null);
		put('Guitar', 127);
		expect(name()).toBe('Bass');
	});
});
