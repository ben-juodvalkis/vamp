import { describe, expect, it, vi, beforeEach } from 'vitest';
import { flushSync } from 'svelte';

// The chain Live reports, as the store would hold it.
type Device = { devicePath: string; className: string; name: string };
const chain = $state<{ selected: string; devices: Device[]; elsewhere: Device[] }>({ selected: 'tracks/1', devices: [], elsewhere: [] });
vi.mock('$lib/stores/v3/normalized.svelte', async (original) => ({
	...(await original<object>()),
	// `tracks/2` is the track a load makes; it is `devices` once selected.
	v3Store: {
		tracks: {
			get: (path: string) => {
				const list = path === chain.selected ? chain.devices : chain.elsewhere;
				return { devices: new Map(list.map((d) => [d.devicePath, d])) };
			}
		}
	}
}));
vi.mock('$lib/stores/v6/selectedTrackStore.svelte', () => ({
	selectedTrackStore: {
		get selectedTrackPath() {
			return chain.selected;
		},
		get devicesByPath() {
			return chain.devices;
		},
		padDevices: () => []
	}
}));
const opened: string[] = [];
vi.mock('$lib/services/deviceViewRouter.svelte', () => ({ openDeviceView: (type: string) => opened.push(type) }));
const picks: Array<[string, string, string]> = [];
vi.mock('$lib/stores/v6/fxChainStore.svelte', () => ({
	RACK_PICK: 'audio-effect-rack',
	fxChainStore: { appoint: vi.fn(), pick: (scope: string, key: string, path: string) => picks.push([scope, key, path]) }
}));

import { openTypeWhenLanded, openViewWhenLanded, openEffectView } from '$lib/services/effectView.svelte';

beforeEach(() => {
	chain.devices = [{ devicePath: 'tracks/1/devices/0', className: 'Gate', name: 'Gate' }];
	chain.selected = 'tracks/1';
	chain.elsewhere = [];
	opened.length = 0;
	picks.length = 0;
});

describe('a loaded effect shows its view', () => {
	it('opens the view once the load lands, picking the device that landed, not the one already there', () => {
		const cancel = openViewWhenLanded({ trackPath: 'tracks/1', padPath: '', name: 'Gate' });
		flushSync();
		expect(opened).toEqual([]);
		chain.devices = [...chain.devices, { devicePath: 'tracks/1/devices/1', className: 'Gate', name: 'Gate' }];
		flushSync();
		expect(opened).toEqual(['gate']);
		expect(picks).toEqual([['tracks/1', 'gate', 'tracks/1/devices/1']]);
		cancel();
	});

	it('opens nothing for a load that never lands', () => {
		const cancel = openViewWhenLanded({ trackPath: 'tracks/1', padPath: '', name: 'Echo' });
		flushSync();
		expect(opened).toEqual([]);
		cancel();
	});

	it('opens the rack view for a rack the app does not know, the chain view for anything else', () => {
		openEffectView({ devicePath: 'tracks/1/devices/2', className: 'AudioEffectGroupDevice', name: 'Dub Space' }, { pickScope: 'tracks/1', padScoped: false });
		openEffectView({ devicePath: 'tracks/1/devices/3', className: 'AuPluginDevice', name: 'Supermassive' }, { pickScope: 'tracks/1', padScoped: false });
		expect(opened).toEqual(['audio-effect-rack', 'chain-device']);
	});
});

describe("a sidebar audio button's amp shows its view", () => {
	const amp = { devicePath: 'tracks/2/devices/0', className: 'AudioEffectGroupDevice', name: 'GuitarBass' };

	it("once its new track is selected and holds it, not for the amp on the track it was tapped from", () => {
		chain.devices = [{ ...amp, devicePath: 'tracks/1/devices/0' }];
		const cancel = openTypeWhenLanded('tracks/2', 'guitar');
		flushSync();
		expect(opened).toEqual([]);
		chain.selected = 'tracks/2';
		chain.devices = [];
		flushSync();
		expect(opened).toEqual([]);
		chain.devices = [amp];
		flushSync();
		expect(opened).toEqual(['guitar']);
		expect(picks).toEqual([['tracks/2', 'guitar', amp.devicePath]]);
		cancel();
	});

	it('not for the amp of the track the new one pushed along', () => {
		chain.elsewhere = [amp];
		const cancel = openTypeWhenLanded('tracks/2', 'guitar');
		chain.selected = 'tracks/2';
		chain.devices = [amp];
		flushSync();
		expect(opened).toEqual([]);
		chain.devices = [];
		flushSync();
		chain.devices = [amp];
		flushSync();
		expect(opened).toEqual(['guitar']);
		cancel();
	});
});
