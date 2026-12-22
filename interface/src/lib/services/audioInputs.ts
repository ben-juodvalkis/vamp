/**
 * Live's audio inputs by the names Live shows (`1/2`, `11/12 Guitar Mic`), for
 * the page that gives a sidebar's audio button its own (ADR-578, ADR-579).
 * Live names them only on an audio track, so a set without one answers none.
 */
import { oscRequest } from '$lib/api/connection/oscRequest';

export const V3_AUDIO_INPUTS_ADDRESS = '/looping/v3/session/audio_inputs';
export const V3_AUDIO_INPUTS_REPLY_ADDRESS = '/looping/v3/session/audio_inputs/reply';
const TIMEOUT_MS = 2000;

/** The names, in Live's order; null when the surface did not answer (Live is closed, or runs an older surface). */
export function fetchAudioInputs(): Promise<string[] | null> {
	return oscRequest<string[] | null>({
		address: V3_AUDIO_INPUTS_ADDRESS,
		idPrefix: 'audio-inputs',
		args: [],
		replies: [V3_AUDIO_INPUTS_REPLY_ADDRESS],
		timeoutMs: TIMEOUT_MS,
		onReply: (_address, args) => ({ value: args.slice(1).map(String) }),
		onTimeout: () => ({ value: null })
	});
}
