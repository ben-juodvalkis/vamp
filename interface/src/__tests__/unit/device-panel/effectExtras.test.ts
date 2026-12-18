import { describe, expect, it } from 'vitest';
import { effectExtras } from '$lib/components/v6/device-panel/effectExtras';
import { EFFECT_ROWS, LEAD } from '$lib/components/v6/device-panel/effectRowsLayout';
import { effectTypeOf } from '$lib/services/effectView.svelte';
import { DEVICE_PRESETS } from '$lib/config/devicePresets';
import constants from '$config/constants.json';

const ROWS = EFFECT_ROWS.map((p) => p.type);
const AUDIO = [...LEAD.audio, ...ROWS];
const MIDI = [...LEAD.midi, ...ROWS];

const chain = (...devices: { name: string; className: string }[]) => devices.map((d, i) => ({ ...d, devicePath: `tracks/0/devices/${i}` }));
const of = (type: string) => ({ name: DEVICE_PRESETS[type].defaultName, className: DEVICE_PRESETS[type].expectedClassName });
const labels = (devices: ReturnType<typeof chain>, placed = AUDIO) => effectExtras(devices, placed, effectTypeOf).map((e) => e.label);

describe('the strip of extras (ADR-570)', () => {
	it('is empty while every effect has a place', () => {
		expect(labels(chain(of('filter'), of('echo'), of('reverb'), of('utility')))).toEqual([]);
	});

	it('lists, in chain order, the effects with no place', () => {
		expect(labels(chain(of('saturator'), of('echo'), of('phaser'), of('gate')))).toEqual(['Saturator', 'Phaser', 'Gate']);
	});

	it('lists every copy of a placed effect the chain holds twice, numbered', () => {
		const devices = chain(of('eq'), of('saturator'), of('eq'));
		const extras = effectExtras(devices, AUDIO, effectTypeOf);
		expect(extras.map((e) => e.label)).toEqual(['EQ 1', 'Saturator', 'EQ 2']);
		expect(extras.map((e) => e.device.devicePath)).toEqual(devices.map((d) => d.devicePath));
		expect(new Set(extras.map((e) => e.key)).size).toBe(3);
	});

	it('lists a rack and a plug-in by their own names', () => {
		const devices = chain({ name: 'Grime', className: 'AudioEffectGroupDevice' }, { name: 'Valhalla', className: 'AuPluginDevice' });
		expect(labels(devices)).toEqual(['Grime', 'Valhalla']);
	});

	it('follows the lead pair: a Guitar has its place on an audio track only', () => {
		expect(labels(chain(of('guitar')), AUDIO)).toEqual([]);
		expect(labels(chain(of('guitar')), MIDI)).toEqual(['Guitar']);
	});

	it('leaves out Permute and the wheels, which have controls of their own', () => {
		const { className, deviceName } = constants.devices.midiWheels;
		expect(labels(chain(of('sequencer'), { name: deviceName, className }), MIDI)).toEqual([]);
	});
});
