/**
 * A Recent sample recorded into Live's temp project follows the recording to
 * the project the set was saved to (2026-12-02).
 */
import { describe, it, expect } from 'vitest';
import { locateRecording } from '$lib/server/recordingLocator';

const NAME = '9-Guitar Mic 0001 [2026-12-02 084524]-1.aif';
const TEMP = `/Users/me/Music/Ableton/Live Recordings/2026-12-02 084107 Temp Project/Samples/Recorded/${NAME}`;
const SAVED = `/Drive/Raw Class Sessions/Erik Lee 12-2-26 Project/Samples/Recorded/${NAME}`;
const OLDER = `/Drive/Old Project/Samples/Recorded/${NAME}`;

function fs(files: Record<string, number>) {
	return {
		mtimeOf: async (p: string) => (p in files ? files[p] : null),
		find: async (name: string) => Object.keys(files).filter((p) => p.endsWith(`/${name}`)),
		allowed: () => true
	};
}

describe('locateRecording', () => {
	it('answers a file that is still there with itself', async () => {
		expect(await locateRecording(TEMP, fs({ [TEMP]: 1, [SAVED]: 2 }))).toBe(TEMP);
	});

	it('follows a deleted temp recording to the saved project, the newest copy', async () => {
		expect(await locateRecording(TEMP, fs({ [OLDER]: 1, [SAVED]: 5 }))).toBe(SAVED);
	});

	it('answers null when no saved copy exists', async () => {
		expect(await locateRecording(TEMP, fs({}))).toBeNull();
	});

	it('takes only an exact name inside a Samples/Recorded folder', async () => {
		const files = {
			[`/Drive/x/Samples/Recorded/prefix ${NAME}`]: 9,
			[`/Drive/Library/${NAME}`]: 9
		};
		expect(await locateRecording(TEMP, fs(files))).toBeNull();
	});

	it('looks for nothing when the missing file is not a recording', async () => {
		let asked = false;
		const r = await locateRecording('/Lib/Samples/kick.wav', {
			mtimeOf: async () => null,
			find: async () => ((asked = true), []),
			allowed: () => true
		});
		expect(r).toBeNull();
		expect(asked).toBe(false);
	});

	it('answers nothing outside the sample gate, for the path or a candidate', async () => {
		const gate = (p: string) => !p.startsWith('/Drive/Old');
		expect(await locateRecording(TEMP, { ...fs({ [OLDER]: 9 }), allowed: gate })).toBeNull();
		expect(await locateRecording(OLDER, { ...fs({ [OLDER]: 9 }), allowed: gate })).toBeNull();
	});

	it('searches for a deleted temp recording the gate no longer passes', async () => {
		// The temp project's `Ableton Project Info` went with the folder.
		const gate = (p: string) => p !== TEMP;
		expect(await locateRecording(TEMP, { ...fs({ [SAVED]: 5 }), allowed: gate })).toBe(SAVED);
	});

	it('answers nothing for a path that is not a sample file', async () => {
		expect(await locateRecording('/x/Samples/Recorded/secret.txt', fs({}))).toBeNull();
	});
});
