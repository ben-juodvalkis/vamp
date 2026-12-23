/**
 * Every device's control, defined once (2026-10-26): the XY, slider or tone
 * pad a device is played by, which parameters it reads and writes, the math
 * between the finger and Live, the values it rests at before a device
 * answers, and how a preset file's saved values read onto it. The FX grid's
 * tiles, the chain overview's cells and the browser's preset tiles all draw
 * from this table, so the three cannot disagree. A tile that draws
 * something of its own (Reverb's portrait, Utility's meter, the EQ's tone
 * pad) still takes its parameters and math from here.
 *
 * Keyed by `DEVICE_PRESETS` key. Parameters are LOM indices, or for a Max
 * device whose indices shift build to build, a name with the measured
 * index as the fallback (`{ name, index }`, resolved by `resolveParam`).
 *
 * Every preset mapping was measured, not read off docs: one preset of each
 * class loaded onto a track in the running Live, its parameters dumped
 * beside the file's values and the device removed
 * (`owner/probes/preset_measure.js`). A native device saves its parameters
 * in the LOM's order (Auto Pan Legacy and Utility do not: by name). Where
 * the file is in display units the conversion is Live's own rail
 * (`presetCurves`, sampled with `preset_rail_sample.js`) or a formula
 * checked against Live's labels. The numbers are in
 * docs/reference/live-api-measurements.md.
 */
import { ECHO } from './echoParams';
import {
	AUTO_PAN,
	frequencyLabel,
	frequencyValue,
	shapeIndex,
	syncRateLabel,
	tileAmount,
	tileFrequency,
	tileSyncStep,
	tileXForFrequency,
	tileXForSyncRate,
	tileYFor
} from './autoPanParams';
import { decayValue } from './hybridReverbParams';
import { AUTO_PAN2, freqValue as autoPan2FreqValue, pictureShape, rateOf, rateParam, rateWrite } from './autoPan2Params';
import { EQ8_GAIN_MAX, EQ8_REST, eq8Band, eq8FreqValue } from './eq8Params';
import { DELAY, DELAY_FEEDBACK_MAX, DELAY_SIXTEENTHS, DELAY_SIXTEENTH_MAX, LIMITER } from './delayParams';
import {
	AUTO_FILTER_PARAM,
	autoFilterAxes,
	autoFilterCurve,
	autoFilterCurveRange,
	djControlValue,
	frequencyToValue
} from './autoFilterParams';
import { GLITCH_LOOP_PARAMS } from './glitchLoopParams';
import { OCTAVE_MIX_MAX, OCTAVE_MIX_PARAM } from './octaveParams';
import { MB_BELOW_RATIO_MID, ratioFromSlider, sliderFromRatio } from './multibandParams';
import { ROAR, roarToneFromPreset } from './roarParams';
import type { CurveType } from './FilterCurve.svelte';
import {
	CHORUS_RATE_HZ,
	DELAY_TIME_SECONDS,
	ECHO_TIME_SECONDS,
	REDUX_SAMPLE_RATE_HZ,
	THRESHOLD_DB,
	UTILITY_OUTPUT_DB,
	railFor
} from '$lib/components/v6/browser/presetCurves';
import { DEVICE_PRESETS } from '$lib/config/devicePresets';
import { MELD_ENGINE, type MeldEngine } from '$lib/components/v6/central/views/meldParams';
import { meldEngineStore } from '$lib/stores/v6/meldEngineStore.svelte';
import { namesDevice } from '$lib/utils/deviceSlotMatch';
import type { PictureKind } from '$lib/components/v6/browser/devicePictures';
import type { ControlGlyphName } from './ControlGlyph.svelte';

/** A LOM parameter index, or a Max device's parameter by name with its measured index as the fallback. */
export type ParamRef = number | { name: string; index: number };
/** A parameter's value, or undefined before the device answers. */
export type Get = (ref: ParamRef) => number | undefined;
/** The parameter writes a gesture makes. */
export type Writes = ReadonlyArray<readonly [ParamRef, number]>;

export interface XyControl {
	kind: 'xy';
	title: string;
	/** Its picture behind the pad, on a chain cell and a browser tile (`devicePictures`). */
	picture?: PictureKind;
	/** A further reading the picture draws from (Tremolo's LFO shape), beyond the pad's position. */
	pictureVariant?(get: Get): number;
	/** A mark beside its title. */
	icon?: ControlGlyphName;
	read(get: Get): { x: number; y: number };
	write(x: number, y: number, get: Get): Writes;
	/** The filter curve drawn behind the dot. */
	curve?(get: Get): CurveType;
	/** The Hz the pad's X spans on that curve, when not the curve's own 20 Hz..20 kHz. */
	curveRange?(get: Get): readonly [number, number] | undefined;
	/** A rate or time drawn on the pad; `display` is Live's label for a parameter, when known. */
	label?(get: Get, display: (ref: ParamRef) => string | undefined): string | undefined;
}
export interface SliderControl {
	kind: 'slider';
	title: string;
	/** Its picture behind the slider, on a chain cell and a browser tile (`devicePictures`). */
	picture?: PictureKind;
	/** A mark beside its title (the racks: Gtr, Bass, Wah). */
	icon?: ControlGlyphName;
	/** The parameter whose label Live gives is the slider's readout; a function when it follows another (Shifter's mode). */
	readout?: ParamRef | ((get: Get) => ParamRef);
	/** Where the fill grows from, 0..1, for a control centered on a neutral value (Multiband's 1 : 1); a function when it follows another. */
	center?: number | ((get: Get) => number | undefined);
	read(get: Get): number;
	write(t: number, get: Get): Writes;
}
export interface EqControl {
	kind: 'eq';
	title: string;
	read(get: Get): { low: number; mid: number; midFreq: number; high: number };
	low(v: number): Writes;
	mid(freq: number, gain: number): Writes;
	high(v: number): Writes;
}
export type Control = XyControl | SliderControl | EqControl;

/**
 * An XY's Y alone, as a slider (Ben, 2026-12-11): a place one unit wide in
 * the effect rows draws its XY this way, and the X stays where it is (the
 * device's own view carries it as a slider). One rule for every XY, so a
 * place's width alone decides which face it gets.
 */
export function ySlider(c: XyControl): SliderControl {
	return {
		kind: 'slider',
		title: c.title,
		picture: c.picture,
		icon: c.icon,
		read: (g) => c.read(g).y,
		write: (t, g) => c.write(c.read(g).x, t, g)
	};
}

/** A preset file's saved values: its class and each parameter by the file's own name. */
export interface SavedPreset {
	className: string;
	params: Record<string, number>;
	labels?: Record<string, string>;
}

export interface DeviceControl {
	control: Control;
	/** The LOM values a preset file opens at, for the parameters the control uses; null when the file lacks them. Absent: the control's rest values. */
	fromPreset?(saved: SavedPreset): Record<number, number> | null;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const db = (gain: number) => (gain > 0 ? 20 * Math.log10(gain) : -Infinity);
/** null when any value is missing from the file. */
const all = (v: Record<number, number>): Record<number, number> | null =>
	Object.values(v).some((x) => x === undefined || Number.isNaN(x)) ? null : v;
/** A threshold saved as a linear factor, on Live's dB rail; below its first label Live puts it at 0 (measured: -70 dB → 0). */
const thresholdValue = (gain: number) => {
	const d = db(gain);
	return d <= THRESHOLD_DB.units[1] ? 0 : railFor(THRESHOLD_DB, d);
};
/** One rack macro, 0..127, as a slider. */
const macroSlider = (title: string, macro = 1, icon?: ControlGlyphName): SliderControl => ({
	kind: 'slider',
	title,
	icon,
	read: (g) => clamp01((g(macro) ?? 0) / 127),
	write: (t) => [[macro, clamp01(t) * 127]]
});
/**
 * The amp racks' tone stacks, rack macros 0..127 resting at Live's 63.5
 * (device_dump on the rig's set, 2026-12-10: Bass Amp's 2 toneBass,
 * 3 toneMid, 4 toneTreble; the Guitar's 6 Bass, 7 Mid, 8 Treble). The racks
 * in that set carry them; the `.adg` files on the effects shelf were saved
 * before them and do not.
 */
export const AMP_TONE = {
	bass: { bass: 2, mid: 3, treble: 4 },
	guitar: { bass: 6, mid: 7, treble: 8 }
} as const;
export const AMP_TONE_REST = 63.5;
/**
 * The Guitar/Bass rack's own macros past the Guitar's eight (device_dump,
 * 2026-12-22): 9 picks the chain, 0 the guitar's and 127 the bass's, and 10
 * is the bass amp's mix. The older Guitar rack leaves both at 0: the guitar.
 */
export const GUITAR_BASS = { gain: 1, chain: 9, bassMix: 10 } as const;
export const isBassChain = (chain: number | undefined) => (chain ?? 0) >= 64;
/** The amount of the amp that is playing: the guitar's Gain, or the bass's mix. */
const ampAmount = (g: Get) => (isBassChain(g(GUITAR_BASS.chain)) ? GUITAR_BASS.bassMix : GUITAR_BASS.gain);
/** A rack preset's macro: `MacroControls.<n>` is `parameters[n + 1]`, value for value (measured on the Guitar rack). */
const macroFromPreset = (s: SavedPreset) => (s.params['MacroControls.0'] === undefined ? null : { 1: s.params['MacroControls.0'] });

const GLITCH_MIX = { name: GLITCH_LOOP_PARAMS.mix.name, index: GLITCH_LOOP_PARAMS.mix.index };
const BLUR_MIX = { name: 'Mix', index: 4 };
/** Chord's Velocity1 and its floor (measured: 0.01, Live's "1.0 %"). */
const CHORD_VELOCITY = 3;
const CHORD_VELOCITY_MIN = 0.01;
/**
 * Comb (`Vamp Devices/Comb/Comb.amxd`, device_dump 2026-10-27): Tune -24..24 st,
 * Mix 0..100, Feedback -100..100, and its LFO on Tune: Amount 0..24 st, Rate
 * 0.01..2 (Live's label is 0.01 + 1.99 · t³ Hz of the rail, 1.587 = 1.00 Hz; max
 * 40 Hz until the same day), Sync
 * Rate 0..15 (8 bars .. 1/32), Shape 0..6, Sync 0 Free / 1 Sync.
 */
export const COMB = {
	tune: { name: 'Tune', index: 1 },
	mix: { name: 'Mix', index: 2 },
	feedback: { name: 'Feedback', index: 3 },
	lfoAmount: { name: 'Amount', index: 4 },
	lfoRate: { name: 'Rate', index: 5 },
	lfoSyncRate: { name: 'Sync Rate', index: 6 },
	lfoShape: { name: 'Shape', index: 7 },
	lfoSync: { name: 'Sync', index: 8 }
} as const;
export const COMB_LFO = { amountMax: 24, rateMin: 0.01, rateMax: 2, syncRateMax: 15 } as const;
const OCTAVE_MIX = { name: 'Mix', index: OCTAVE_MIX_PARAM };
const CHANCE = { name: 'Chance', index: 1 };
/** Pitch Hack's Dry / Wet, 0..100 % (device_dump, 2026-10-15; the .adv saves it under the same short name). */
const PITCH_HACK_MIX = { name: 'Dry / Wet', index: 2 };
/** A Max device's saved values, by name, at each parameter's fallback index; null when the file lacks one. */
const byName = (s: SavedPreset, ...refs: Array<{ name: string; index: number }>) =>
	all(Object.fromEntries(refs.map((r) => [r.index, s.params[r.name]])));
/** Live's Shifter (device_dump, 2026-10-26): Mode 0..2 (Pitch, Freq, Ring), each mode's amount its own parameter. */
const SHIFTER = { pitch: 13, freq: 17, ringMod: 18, mode: 32, ring: 2, ringModMax: 0.75 } as const;
/** The Shifter's mode; a ghost, which loads into Ring, reads as Ring. */
const shifterMode = (g: Get) => Math.round(g(SHIFTER.mode) ?? SHIFTER.ring);
const shifterAmount = (g: Get) => [SHIFTER.pitch, SHIFTER.freq, SHIFTER.ringMod][shifterMode(g)] ?? SHIFTER.ringMod;

/** Auto Pan-Tremolo's rate parameters at a fresh insert on the rig (its User Library default: 16th mode, 2/16). */
const AUTO_PAN2_RATE_REST: Record<number, number> = { [AUTO_PAN2.freq]: 0.36, [AUTO_PAN2.time]: 0.1974, [AUTO_PAN2.synced]: 6, [AUTO_PAN2.sixteenth]: 2 };
const autoPan2Mode = (g: Get) => g(AUTO_PAN2.lfoMode) ?? 5;
/** EQ Eight's tile plays band 3 (a bell at 1 kHz on a fresh insert). */
const EQ8_TILE_BAND = 3;
/** A repeated saved name's n-th occurrence (1-based), as the server keys it (`Freq#5`). */
const nth = (s: SavedPreset, name: string, n: number) => s.params[n === 1 ? name : `${name}#${n}`];
/** The Limiter's level knob: Input Gain, or Output under Maximize. */
const limiterLevel = (g: Get) => ((g(LIMITER.maximize) ?? 0) >= 0.5 ? LIMITER.output : LIMITER.gain);
const delaySynced = (g: Get) => (g(DELAY.syncL) ?? 1) >= 0.5;

export const DEVICE_CONTROLS: Readonly<Partial<Record<string, DeviceControl>>> = {
	// Measured: Auto Pan-Tremolo (2026-11-06, the rig's default preset).
	// Saved in the LOM's order and units but LFO Freq, in Hz (0.1 · 600^v:
	// 1 Hz → 0.3600). X is the rate LFO Mode picks, slow to fast; Y is the
	// Tremolo tile's (depth from the middle, Invert below it).
	autoPanTremolo: {
		control: {
			kind: 'xy',
			title: 'Auto Pan', picture: 'tremolo',
			// Tremolo mode takes no waveform (Live shows Harmonic and Vintage there): a sine.
			pictureVariant: (g) => ((g(AUTO_PAN2.mode) ?? 1) >= 0.5 ? 2 : pictureShape(g(AUTO_PAN2.wave) ?? 0)),
			read: (g) => {
				const rate = rateParam(autoPan2Mode(g));
				return {
					x: rateOf(autoPan2Mode(g), g(rate) ?? AUTO_PAN2_RATE_REST[rate]),
					y: tileYFor(g(AUTO_PAN2.amount) ?? 0, (g(AUTO_PAN2.invert) ?? 0) >= 0.5)
				};
			},
			write: (x, y, g) => {
				const { amount, invert } = tileAmount(y);
				return [rateWrite(autoPan2Mode(g), x), [AUTO_PAN2.amount, amount], [AUTO_PAN2.invert, invert]];
			},
			label: (g, display) => display(rateParam(autoPan2Mode(g)))
		},
		fromPreset: (s) =>
			all({
				[AUTO_PAN2.mode]: s.params.Mode,
				[AUTO_PAN2.amount]: s.params.Modulation_Amount,
				[AUTO_PAN2.wave]: s.params.Modulation_Waveform,
				[AUTO_PAN2.invert]: s.params.Modulation_Invert,
				[AUTO_PAN2.lfoMode]: s.params.Modulation_TimeMode,
				[AUTO_PAN2.freq]: autoPan2FreqValue(s.params.Modulation_Frequency),
				[AUTO_PAN2.synced]: s.params.Modulation_SyncedRate,
				[AUTO_PAN2.sixteenth]: s.params.Modulation_Sixteenth
			})
	},
	// Measured: EQ Eight and Bancroft Studio Resonances (2026-11-06). Each
	// band saves IsOn, Mode, Freq (Hz → log(hz/10)/log(2200): 2548 Hz →
	// 0.7199), Gain (dB, as the LOM) and Q, band by band, A then B; band 3's
	// A is each name's fifth. The tile is band 3: frequency across, gain up.
	eq8: {
		control: {
			kind: 'xy',
			title: 'EQ Eight', picture: 'bell',
			read: (g) => {
				const b = eq8Band(EQ8_TILE_BAND);
				return { x: g(b.freq) ?? EQ8_REST.freq[EQ8_TILE_BAND - 1], y: clamp01(((g(b.gain) ?? 0) + EQ8_GAIN_MAX) / (2 * EQ8_GAIN_MAX)) };
			},
			write: (x, y, g) => {
				const b = eq8Band(EQ8_TILE_BAND);
				const on: Writes = (g(b.on) ?? EQ8_REST.on[EQ8_TILE_BAND - 1]) < 0.5 ? [[b.on, 1]] : [];
				return [...on, [b.freq, clamp01(x)], [b.gain, (2 * clamp01(y) - 1) * EQ8_GAIN_MAX]];
			},
			label: (g, display) => display(eq8Band(EQ8_TILE_BAND).freq)
		},
		fromPreset: (s) => {
			const b = eq8Band(EQ8_TILE_BAND);
			const n = 2 * EQ8_TILE_BAND - 1;
			const hz = nth(s, 'Freq', n);
			return all({ [b.on]: nth(s, 'IsOn', n), [b.freq]: hz === undefined ? NaN : eq8FreqValue(hz), [b.gain]: nth(s, 'Gain', n) });
		}
	},
	// Measured: Delay, PingPong v 8 and Simple Delay v8 (2026-11-06). Sync
	// and the 16th step (0..7) as saved; L Time in seconds on Live's rail
	// (0.375 s → 0.5954); Feedback a fraction of 95 % (0.6 → 0.6316). X is
	// the time (the 16th steps when synced), Y the feedback.
	delay: {
		control: {
			kind: 'xy',
			title: 'Delay', picture: 'taps',
			read: (g) => ({
				x: delaySynced(g) ? clamp01((g(DELAY.sixteenthL) ?? 1) / DELAY_SIXTEENTH_MAX) : clamp01(g(DELAY.timeL) ?? 0.5954),
				y: clamp01(g(DELAY.feedback) ?? 0)
			}),
			write: (x, y, g) => [
				delaySynced(g) ? [DELAY.sixteenthL, Math.round(clamp01(x) * DELAY_SIXTEENTH_MAX)] : [DELAY.timeL, clamp01(x)],
				[DELAY.feedback, clamp01(y)]
			],
			label: (g, display) =>
				delaySynced(g) ? `${DELAY_SIXTEENTHS[Math.round(g(DELAY.sixteenthL) ?? 1)] ?? ''} / 16` : display(DELAY.timeL)
		},
		fromPreset: (s) =>
			all({
				[DELAY.syncL]: s.params.DelayLine_SyncL,
				[DELAY.timeL]: railFor(DELAY_TIME_SECONDS, s.params.DelayLine_TimeL),
				[DELAY.sixteenthL]: s.params.DelayLine_SyncedSixteenthL,
				[DELAY.feedback]: s.params.Feedback / DELAY_FEEDBACK_MAX
			})
	},
	// Limiter (2026-11-06): its Input Gain, -24..24 dB on 0..1 with 0 dB at
	// the middle; under Maximize the same knob is Output, -24..0 dB (the
	// manual, §29.24). No preset of it on the rig to measure, so a browser
	// tile draws the rest value.
	limiter: {
		control: {
			kind: 'slider',
			title: 'Limit', picture: 'ceiling',
			readout: (g) => limiterLevel(g),
			center: (g) => (limiterLevel(g) === LIMITER.gain ? 0.5 : undefined),
			read: (g) => clamp01(g(limiterLevel(g)) ?? (limiterLevel(g) === LIMITER.gain ? 0.5 : 1)),
			write: (t, g) => [[limiterLevel(g), clamp01(t)]]
		}
	},
	// Measured: Disco Filter. Frequency in Hz → log(hz/20)/log(1000).
	// The pad moves what Live's own XY display moves in the filter type
	// (measured on the panel, 2026-11-29, `autoFilterParams`): Frequency ×
	// Resonance, DJ's Control × Resonance, Vowel's Pitch × Formant. A ghost
	// is a Low-pass. DJ Control saved -1..1, Vowel Pitch in st, Formant as is.
	filter: {
		control: {
			kind: 'xy',
			title: 'Filter',
			read: (g) => {
				const { x, y } = autoFilterAxes(g(AUTO_FILTER_PARAM.type) ?? 0);
				return { x: x.toUnit(g(x.index) ?? x.rest), y: y.toUnit(g(y.index) ?? y.rest) };
			},
			write: (x, y, g) => {
				const axes = autoFilterAxes(g(AUTO_FILTER_PARAM.type) ?? 0);
				return [
					[axes.x.index, axes.x.fromUnit(x)],
					[axes.y.index, axes.y.fromUnit(y)]
				];
			},
			curve: (g) => autoFilterCurve(g(AUTO_FILTER_PARAM.type) ?? 0, g(AUTO_FILTER_PARAM.control)),
			curveRange: (g) => autoFilterCurveRange(g(AUTO_FILTER_PARAM.type) ?? 0, g(AUTO_FILTER_PARAM.control))
		},
		fromPreset: (s) =>
			s.params.Filter_Frequency === undefined
				? null
				: {
						[AUTO_FILTER_PARAM.frequency]: frequencyToValue(s.params.Filter_Frequency),
						[AUTO_FILTER_PARAM.resonance]: s.params.Filter_Resonance ?? 0,
						[AUTO_FILTER_PARAM.type]: s.params.Filter_Type ?? 0,
						[AUTO_FILTER_PARAM.control]: djControlValue(s.params.Filter_DjControl ?? 0),
						[AUTO_FILTER_PARAM.pitch]: s.params.Filter_VowelPitch ?? 0,
						[AUTO_FILTER_PARAM.formant]: s.params.Filter_VowelFormant ?? 0
					}
	},
	// Measured: A Bit Tipsy. L Sync true/false; L Time seconds on Live's rail
	// (0.375 s → 0.5653); L 16th as is; Feedback a fraction of 150 %
	// (0.6071 → 0.4048); Dry Wet as is.
	echo: {
		control: {
			kind: 'xy',
			title: 'Echo', picture: 'rings',
			read: (g) => {
				const synced = (g(ECHO.sync) ?? 1) >= 0.5;
				// No time to read yet (a ghost): the middle, so a first drag has room both ways (Ben, 2026-12-20).
				const known = g(synced ? ECHO.sixteenths : ECHO.time) !== undefined;
				return {
					x: known ? ECHO.timeTFrom(synced, g(ECHO.sixteenths), g(ECHO.time)) : 0.5,
					y: clamp01(g(ECHO.feedback) ?? 0)
				};
			},
			write: (x, y) => [...ECHO.timeWrites(x), ...ECHO.feedbackMixWrites(y)],
			label: (g, display) => ECHO.timeLabel((g(ECHO.sync) ?? 1) >= 0.5, g(ECHO.sixteenths), display(ECHO.time), g(ECHO.time))
		},
		fromPreset: (s) =>
			all({
				[ECHO.sync]: s.params.Delay_SyncL,
				[ECHO.time]: railFor(ECHO_TIME_SECONDS, s.params.Delay_TimeL),
				[ECHO.sixteenths]: s.params.Delay_SyncedSixteenthL,
				[ECHO.feedback]: s.params.Feedback / 1.5,
				[ECHO.mix]: s.params.DryWet
			})
	},
	// Measured by name: LFO Type = RateType, Amount = LfoAmount, Frequency
	// in Hz (0.05 · 1800^v: 1.00 Hz → 0.3997), Sync Rate = BeatRate,
	// Invert = LfoInvert.
	tremolo: {
		control: {
			kind: 'xy',
			title: 'Tremolo', picture: 'tremolo',
			// The LFO shape the Tremolo view's tab shows (the user, 2026-10-26): 0 saw down, 1 square, 2 sine, 3 triangle.
			pictureVariant: (g) => shapeIndex(g(AUTO_PAN.waveform) ?? 2, g(AUTO_PAN.shape) ?? 0) ?? 2,
			read: (g) => {
				const synced = (g(AUTO_PAN.lfoType) ?? 1) >= 0.5;
				return {
					x: synced ? tileXForSyncRate(g(AUTO_PAN.syncRate) ?? 6) : tileXForFrequency(g(AUTO_PAN.frequency) ?? 0.5),
					y: tileYFor(g(AUTO_PAN.amount) ?? 0, (g(AUTO_PAN.invert) ?? 0) >= 0.5)
				};
			},
			write: (x, y) => {
				const { amount, invert } = tileAmount(y);
				return [
					[AUTO_PAN.syncRate, tileSyncStep(x)],
					[AUTO_PAN.frequency, tileFrequency(x)],
					[AUTO_PAN.amount, amount],
					[AUTO_PAN.invert, invert]
				];
			},
			label: (g) =>
				(g(AUTO_PAN.lfoType) ?? 1) >= 0.5 ? syncRateLabel(g(AUTO_PAN.syncRate) ?? 6) : frequencyLabel(g(AUTO_PAN.frequency) ?? 0.5)
		},
		fromPreset: (s) =>
			all({
				[AUTO_PAN.lfoType]: s.params.RateType,
				[AUTO_PAN.amount]: s.params.LfoAmount,
				[AUTO_PAN.frequency]: frequencyValue(s.params.Frequency),
				[AUTO_PAN.syncRate]: s.params.BeatRate,
				[AUTO_PAN.invert]: s.params.LfoInvert ?? 0
			})
	},
	// Measured: Car Garage. Decay in seconds (0.514 s → 0.1667); Dry/Wet as
	// is. The grid tile draws the reverb's portrait over the same two.
	reverb: {
		control: {
			kind: 'xy',
			title: 'Reverb',
			// Its picture on a browser tile (its chain cell draws its own portrait).
			picture: 'tail',
			read: (g) => ({ x: g(10) ?? 0.5, y: g(53) ?? 0 }),
			write: (x, y) => [
				[10, x],
				[53, y]
			]
		},
		fromPreset: (s) => (s.params.Algorithm_Decay === undefined ? null : { 10: decayValue(s.params.Algorithm_Decay), 53: s.params.DryWet ?? 1 })
	},
	// Measured: Boom Capture. Gains are linear factors: shelves on ±15 dB
	// (4.158 → 12.4 dB → 0.9134), mid ±12 dB; Mid Freq Hz on 120 Hz..7.5 kHz, log.
	eq: {
		control: {
			kind: 'eq',
			title: 'EQ',
			read: (g) => ({ low: g(2) ?? 0.5, mid: g(3) ?? 0.5, midFreq: g(4) ?? 0.625, high: g(5) ?? 0.5 }),
			low: (v) => [[2, v]],
			mid: (f, gain) => [
				[4, f],
				[3, gain]
			],
			high: (v) => [[5, v]]
		},
		fromPreset: (s) =>
			all({
				2: clamp01((db(s.params.LowShelfGain) + 15) / 30),
				3: clamp01((db(s.params.MidGain) + 12) / 24),
				4: clamp01(Math.log(s.params.MidFrequency / 120) / Math.log(7500 / 120)),
				5: clamp01((db(s.params.HighShelfGain) + 15) / 30)
			})
	},
	// Measured: Chorus Bass. Rate Hz on Live's rail (0.66 Hz → 0.373).
	chorus: {
		control: {
			kind: 'xy',
			title: 'Chorus', picture: 'waves',
			read: (g) => ({ x: g(3) ?? 0.5, y: g(15) ?? 0 }),
			write: (x, y) => [
				[3, x],
				[15, y]
			]
		},
		fromPreset: (s) => all({ 3: railFor(CHORUS_RATE_HZ, s.params.Rate), 15: s.params.DryWet })
	},
	// Measured: Bonzo on the Dials. Transients (-1..1) and Dry/Wet as is.
	drum: {
		control: {
			kind: 'xy',
			title: 'Drum', picture: 'drum',
			read: (g) => ({ x: ((g(6) ?? 0) + 1) / 2, y: g(13) ?? 0 }),
			write: (x, y) => [
				[6, 2 * x - 1],
				[13, y]
			]
		},
		fromPreset: (s) => all({ 6: s.params.TransientShaping, 13: s.params.DryWet })
	},
	// Measured: 808 Shaper. Drive dB on ±36 (0 dB → 0.5), Output dB on
	// -36..0 (0 dB → 1). One axis: drive up, output down with it, wet with it.
	saturator: {
		control: {
			kind: 'slider',
			title: 'Drive',
			picture: 'shaper',
			read: (g) => clamp01(((g(1) ?? 0.5) - 0.5) / 0.5),
			write: (t) => [
				[1, 0.5 + 0.5 * t],
				[10, 1 - 0.5 * t],
				[11, t]
			]
		},
		fromPreset: (s) => all({ 1: clamp01((s.params.PreDrive + 36) / 72), 10: clamp01((s.params.PostDrive + 36) / 36), 11: s.params.DryWet })
	},
	// Measured: Roar (2026-11-07). The Input's Tone across (2, 0..1, its zero
	// in the middle), Stage 1's shaper Amount up (11, 0..1), which turns the
	// shaper on (9) when it is off (user, 2026-12-02; Drive and Dry/Wet are
	// knobs on the view now). A preset saves Tone as `Input_ToneAmount`,
	// -1..1, and the Amount as `Stage1_Shaper_Amount`, as is (Core Library).
	roar: {
		control: {
			kind: 'xy',
			title: 'Roar',
			picture: 'shaper',
			read: (g) => ({ x: g(ROAR.tone) ?? 0.5, y: g(ROAR.shaper1Amt) ?? 0 }),
			write: (x, y, g) => [
				...((g(ROAR.shaper1On) ?? 1) < 0.5 ? ([[ROAR.shaper1On, 1]] as const) : []),
				[ROAR.tone, x],
				[ROAR.shaper1Amt, y]
			]
		},
		fromPreset: (s) =>
			s.params.Input_ToneAmount === undefined || s.params.Stage1_Shaper_Amount === undefined
				? null
				: { [ROAR.tone]: roarToneFromPreset(s.params.Input_ToneAmount), [ROAR.shaper1Amt]: s.params.Stage1_Shaper_Amount }
	},
	// Measured: Pedal (2026-10-26). Gain is Drive (2), 0..1 as saved; 9 is
	// Dry/Wet 0..1. One axis moves both, Drive and Mix together, as the
	// Saturator's does (user, 2026-11-17); the Pedal view sets each apart.
	pedal: {
		control: {
			kind: 'slider',
			title: 'Drive',
			picture: 'stompbox',
			read: (g) => clamp01(g(2) ?? 0),
			write: (t) => [
				[2, clamp01(t)],
				[9, clamp01(t)]
			]
		},
		fromPreset: (s) => (s.params.Gain === undefined ? null : { 2: s.params.Gain })
	},
	// Measured: Bass - Low Extender. Threshold and Makeup in dB, as the LOM:
	// threshold to -40 dB with makeup to +20 dB on one slider.
	squash: {
		control: {
			kind: 'slider',
			title: 'Glue', picture: 'vu',
			read: (g) => clamp01((g(1) ?? 0) / -40),
			write: (t) => [
				[1, -40 * t],
				[3, 20 * t]
			]
		},
		fromPreset: (s) => all({ 1: s.params.Threshold, 3: s.params.Makeup })
	},
	// Measured: Gate (2026-10-26). Threshold a linear factor on Live's dB
	// rail (0.000316 → -70 dB → 0); Release ms, 0.1 · 30000^v (15 → 0.486).
	gate: {
		control: {
			kind: 'xy',
			title: 'Gate', picture: 'gate',
			read: (g) => ({ x: g(4) ?? 0.5, y: g(1) ?? 0 }),
			write: (x, y) => [
				[4, x],
				[1, y]
			]
		},
		fromPreset: (s) =>
			s.params.Threshold === undefined || s.params.Release === undefined
				? null
				: { 1: thresholdValue(s.params.Threshold), 4: clamp01(Math.log(s.params.Release / 0.1) / Math.log(30000)) }
	},
	// Measured: Grain Delay (2026-11-11, the rig's set, device_dump.js): 3 Pitch
	// -36..12 semitones (not quantized; Live labels "-12.0", "0.00", "7.00"),
	// 5 Feedback 0..0.95 ("0.0 %" .. "95 %"). The user's call: Pitch across,
	// Feedback up. Pitch lands on whole semitones; it rests at 0, three
	// quarters across. No preset reading yet: not measured.
	grainDelay: {
		control: {
			kind: 'xy',
			title: 'Grain',
			read: (g) => ({ x: ((g(3) ?? 0) + 36) / 48, y: (g(5) ?? 0) / 0.95 }),
			write: (x, y) => [
				[3, Math.round(x * 48) - 36],
				[5, y * 0.95]
			],
			label: (g) => {
				const st = Math.round(g(3) ?? 0);
				return `${st > 0 ? '+' : ''}${st} st`;
			}
		}
	},
	// Measured: Compressor (2026-10-26). Threshold a linear factor on the
	// same dB rail as Gate's (Live's labels agree at every quarter): 1.995
	// (+6 dB) → 1.
	compressor: {
		control: { kind: 'slider', title: 'Comp', picture: 'compress', read: (g) => clamp01(g(1) ?? 1), write: (t) => [[1, clamp01(t)]] },
		fromPreset: (s) => (s.params.Threshold === undefined ? null : { 1: thresholdValue(s.params.Threshold) })
	},
	// Measured: Multiband Dynamics (2026-10-26). Below Ratio (Mid), -3..1 as
	// saved (0 → 0, Live's 1 : 1.00); the slider is the Glue view's rail,
	// expansion below its middle and compression above (sliderFromRatio).
	ott: {
		control: {
			kind: 'slider',
			title: 'Ratio', picture: 'ratio',
			readout: MB_BELOW_RATIO_MID,
			center: 0.5,
			read: (g) => sliderFromRatio(g(MB_BELOW_RATIO_MID) ?? 0),
			write: (t) => [[MB_BELOW_RATIO_MID, ratioFromSlider(t)]]
		},
		fromPreset: (s) => (s.params.BelowRatioMid === undefined ? null : { [MB_BELOW_RATIO_MID]: s.params.BelowRatioMid })
	},
	// Measured: Utility. Output is the file's Gain, a linear factor (1 → 0 dB
	// → 0 on the -1..1 rail). The grid tile draws the track's meter behind it.
	utility: {
		control: { kind: 'slider', title: 'Gain', readout: 9, read: (g) => clamp01(((g(9) ?? 0) + 1) / 2), write: (t) => [[9, 2 * clamp01(t) - 1]] },
		fromPreset: (s) => (s.params.Gain === undefined ? null : { 9: railFor(UTILITY_OUTPUT_DB, db(s.params.Gain)) })
	},
	// Measured: Airpusher. Chance as is.
	variation: {
		control: { kind: 'slider', title: 'Stutter', picture: 'repeat', read: (g) => clamp01(g(1) ?? 0), write: (t) => [[1, clamp01(t)]] },
		fromPreset: (s) => (s.params.Chance === undefined ? null : { 1: s.params.Chance })
	},
	// Measured: Velocity (2026-10-26). Random is 0..64 in Live (not 127),
	// saved as is.
	velocity: {
		control: { kind: 'slider', title: 'Rand Vel', readout: 3, picture: 'velocity', read: (g) => clamp01((g(3) ?? 0) / 64), write: (t) => [[3, clamp01(t) * 64]] },
		fromPreset: (s) => (s.params.Random === undefined ? null : { 3: s.params.Random })
	},
	// Measured: Arpeggiator (2026-10-26). Synced Rate 0..13 (1/128..1/1),
	// Gate 1..200 %, both as saved; the preset saves the device off. Rate
	// across in its fourteen steps, Gate up: the bottom switches the device
	// off, as the Arpeggiator view's Gate does, and any other height on.
	arpeggiator: {
		control: {
			kind: 'xy',
			title: 'Arp', picture: 'arp',
			// The run's pattern and octave passes: Style (1) plus 100 × Steps (14).
			pictureVariant: (g) => Math.round(g(1) ?? 0) + 100 * Math.round(g(14) ?? 0),
			read: (g) => ({ x: clamp01((g(5) ?? 6) / 13), y: (g(0) ?? 0) < 0.5 ? 0 : clamp01(((g(8) ?? 1) - 1) / 199) }),
			write: (x, y) => [
				[5, Math.round(clamp01(x) * 13)],
				[0, y > 0 ? 1 : 0],
				[8, 1 + clamp01(y) * 199]
			],
			label: (_g, display) => display(5)
		},
		fromPreset: (s) => all({ 0: s.params.On, 5: s.params.SyncedRate, 8: s.params.Gate })
	},
	// Measured: Chord (2026-10-27). Velocity1 0.01..2 (1.0 % .. 200 %,
	// default 1 = 100 %), as saved. One slider on the first added note's
	// velocity (the user, 2026-10-27); the view has the rest.
	chord: {
		control: {
			kind: 'slider',
			title: 'Velocity', picture: 'chord',
			readout: CHORD_VELOCITY,
			read: (g) => clamp01(((g(CHORD_VELOCITY) ?? 1) - CHORD_VELOCITY_MIN) / (2 - CHORD_VELOCITY_MIN)),
			write: (t) => [[CHORD_VELOCITY, CHORD_VELOCITY_MIN + clamp01(t) * (2 - CHORD_VELOCITY_MIN)]]
		},
		fromPreset: (s) => (s.params.Velocity1 === undefined ? null : { [CHORD_VELOCITY]: s.params.Velocity1 })
	},
	// Measured: Blue. Chance as is.
	random: {
		control: { kind: 'slider', title: 'Rand Oct', readout: 1, picture: 'scatter', read: (g) => clamp01(g(1) ?? 0), write: (t) => [[1, clamp01(t)]] },
		fromPreset: (s) => (s.params.Chance === undefined ? null : { 1: s.params.Chance })
	},
	// Measured: Redux (2026-10-26). Post-Filter -4..4 → (v + 4) / 8 (0 →
	// 0.5); Sample Rate Hz on Live's rail (40 kHz → 1). Y is the sample rate
	// turned over: up is crunchier.
	redux: {
		control: {
			kind: 'xy',
			title: 'Redux', picture: 'stairs',
			read: (g) => ({ x: g(8) ?? 0.5, y: 1 - (g(1) ?? 1) }),
			write: (x, y) => [
				[8, x],
				[1, 1 - y]
			]
		},
		fromPreset: (s) =>
			all({ 8: clamp01((s.params.PostFilterValue + 4) / 8), 1: railFor(REDUX_SAMPLE_RATE_HZ, s.params.SampleRate) })
	},
	// Measured: Phaser-Flanger (2026-10-26). LFO 1 Freq is 0..1 on Live's
	// own rail, 0.01 Hz · 4000^v (the file's 0.1486 Hz → 0.3254); Feedback
	// 0..1 (Live's 99 % at 1), saved 0 → 0. X speed, Y feedback.
	phaser: {
		control: {
			kind: 'xy',
			title: 'Phaser', picture: 'notches',
			read: (g) => ({ x: g(3) ?? 0.3254, y: g(25) ?? 0 }),
			write: (x, y) => [
				[3, x],
				[25, y]
			]
		},
		fromPreset: (s) =>
			all({ 3: clamp01(Math.log(s.params.Modulation_Frequency / 0.01) / Math.log(4000)), 25: s.params.Feedback })
	},
	// Measured: Shifter (2026-10-26). RM Coarse Hz on 1 · 10000^v (1 Hz →
	// 0), capped at 0.75 (1 kHz) as the Pedal view caps it; Mode 2 is Ring,
	// set with the first write when it is not.
	shifter: {
		// One Amount for whichever mode is on (user, 2026-10-26: "just one
		// slider for amount, and the 3-way switch"): Pitch Coarse ±24 st,
		// FShift Coarse ±10 kHz (both centered), or RM Coarse to 1 kHz. A
		// ghost loads into Ring.
		control: {
			kind: 'slider',
			title: 'Shifter', picture: 'ringmod',
			readout: shifterAmount,
			center: (g) => (shifterMode(g) === SHIFTER.ring ? undefined : 0.5),
			read: (g) => {
				const m = shifterMode(g);
				if (m === 0) return clamp01(((g(SHIFTER.pitch) ?? 0) + 24) / 48);
				if (m === 1) return clamp01(g(SHIFTER.freq) ?? 0.5);
				return clamp01((g(SHIFTER.ringMod) ?? 0) / SHIFTER.ringModMax);
			},
			write: (t, g) => {
				const m = shifterMode(g);
				const mode: Writes = g(SHIFTER.mode) === undefined ? [[SHIFTER.mode, SHIFTER.ring]] : [];
				if (m === 0) return [[SHIFTER.pitch, Math.round(clamp01(t) * 48 - 24)]];
				if (m === 1) return [[SHIFTER.freq, clamp01(t)]];
				return [...mode, [SHIFTER.ringMod, clamp01(t) * SHIFTER.ringModMax]];
			}
		},
		fromPreset: (s) =>
			s.params.ModBasedShifting_RingMod_Coarse === undefined
				? null
				: {
						[SHIFTER.ringMod]: clamp01(Math.log10(s.params.ModBasedShifting_RingMod_Coarse) / 4),
						[SHIFTER.mode]: s.params.Global_ShifterMode ?? 0,
						// Semitones as the LOM; Live's FShift rail is linear, -10..10 kHz over 0..1.
						[SHIFTER.pitch]: s.params.Pitch_Coarse ?? 0,
						[SHIFTER.freq]: clamp01(((s.params.ModBasedShifting_FShift_Coarse ?? 0) + 10000) / 20000)
					}
	},
	// Max devices (2026-10-26): parameters by the name Live gives them, the
	// `.amxd`'s `parameter_shortname`, with the measured index as fallback;
	// the file saves each at the value Live opens it at (measured: Pitch Shift
	// Mix 100, Comb Mix and Feedback 17.58, Blur Mix 0, Note Chance 100,
	// GlitchLoop Dry/Wet 35.7033), in Live's units.
	smudge: {
		control: { kind: 'slider', title: 'Blur', picture: 'smear', read: (g) => clamp01((g(BLUR_MIX) ?? 0) / 100), write: (t) => [[BLUR_MIX, clamp01(t) * 100]] },
		fromPreset: (s) => byName(s, BLUR_MIX)
	},
	comb: {
		control: {
			kind: 'xy',
			title: 'Comb', picture: 'comb',
			read: (g) => ({ x: ((g(COMB.tune) ?? 0) + 24) / 48, y: clamp01((g(COMB.feedback) ?? 17.58) / 100) }),
			write: (x, y) => [
				[COMB.tune, -24 + 48 * x],
				[COMB.mix, y * 100],
				[COMB.feedback, y * 100]
			]
		},
		fromPreset: (s) => byName(s, COMB.tune, COMB.mix, COMB.feedback)
	},
	glitchLoop: {
		control: {
			kind: 'slider',
			title: 'Glitch', picture: 'glitch',
			read: (g) => clamp01((g(GLITCH_MIX) ?? 0) / GLITCH_LOOP_PARAMS.mix.max),
			write: (t) => [[GLITCH_MIX, clamp01(t) * GLITCH_LOOP_PARAMS.mix.max]]
		},
		fromPreset: (s) => byName(s, GLITCH_MIX)
	},
	octave: {
		control: {
			kind: 'slider',
			title: 'Pitch', picture: 'octaves',
			read: (g) => clamp01((g(OCTAVE_MIX) ?? 0) / OCTAVE_MIX_MAX),
			write: (t) => [[OCTAVE_MIX, clamp01(t) * OCTAVE_MIX_MAX]]
		},
		fromPreset: (s) => byName(s, OCTAVE_MIX)
	},
	// Pitch Hack: its Mix (user, 2026-10-26: "should be a slider for mix").
	pitchHack: {
		control: {
			kind: 'slider',
			title: 'Mix', readout: PITCH_HACK_MIX, picture: 'reverse',
			read: (g) => clamp01((g(PITCH_HACK_MIX) ?? 0) / 100),
			write: (t) => [[PITCH_HACK_MIX, Math.round(clamp01(t) * 100)]]
		},
		fromPreset: (s) => byName(s, PITCH_HACK_MIX)
	},
	chance: {
		control: { kind: 'slider', title: 'Chance', readout: CHANCE, picture: 'chance', read: (g) => clamp01((g(CHANCE) ?? 100) / 100), write: (t) => [[CHANCE, Math.round(clamp01(t) * 100)]] },
		fromPreset: (s) => byName(s, CHANCE)
	},
	// Racks the app knows: macro 1, as their tiles and views drive it.
	guitar: {
		control: {
			kind: 'slider',
			title: 'Gtr/Bass',
			icon: 'guitar',
			read: (g) => clamp01((g(ampAmount(g)) ?? 0) / 127),
			write: (t, g) => [[ampAmount(g), clamp01(t) * 127]]
		},
		fromPreset: macroFromPreset
	},
	// The Bass Amp drawn as a full stack (user, 2026-10-26), not the Gtr's amp mark.
	bass: { control: { ...macroSlider('Bass', 1), picture: 'stack' }, fromPreset: macroFromPreset },
	wah: { control: macroSlider('Wah', 1, 'wah'), fromPreset: macroFromPreset }
};

/** A parameter's index on a device whose parameter names are `names`. */
export function resolveParam(ref: ParamRef, names: readonly string[] = []): number {
	if (typeof ref === 'number') return ref;
	const byName = names.indexOf(ref.name);
	return byName >= 0 ? byName : ref.index;
}

/** The control for a `DEVICE_PRESETS` key, or null. */
export function controlFor(key: string | null | undefined): Control | null {
	return (key && DEVICE_CONTROLS[key]?.control) || null;
}

const RACK_CLASSES = new Set(['AudioEffectGroupDevice', 'MidiEffectGroupDevice']);

/**
 * The `DEVICE_PRESETS` key a preset file is: a native class names its key
 * outright; a Max device or a rack goes by the name Live gives it, which is
 * the file's.
 */
export function deviceKeyForPreset(className: string, name: string): string | null {
	for (const [key, config] of Object.entries(DEVICE_PRESETS)) {
		if (!DEVICE_CONTROLS[key]) continue;
		if (config.native) {
			if (config.expectedClassName === className) return key;
		} else if (namesDevice(config, name) && (className === '' || className === config.expectedClassName)) {
			return key;
		}
	}
	return null;
}

/**
 * What a browser preset tile draws: its device's control and the values the
 * file saves, or null when the device has no control or the file lacks the
 * values. A rack the app does not know is its first macro, named as the rack
 * names it.
 */
export function presetControl(saved: SavedPreset | null, name: string): { control: Control; values: Record<number, number> } | null {
	if (!saved) return null;
	const key = deviceKeyForPreset(saved.className, name);
	const entry = key ? DEVICE_CONTROLS[key] : undefined;
	if (entry) {
		if (!entry.fromPreset) return { control: entry.control, values: {} };
		const values = entry.fromPreset(saved);
		return values ? { control: entry.control, values } : null;
	}
	if (RACK_CLASSES.has(saved.className)) {
		const values = macroFromPreset(saved);
		return values ? { control: macroSlider(saved.labels?.['MacroDisplayNames.0'] || 'Macro 1'), values } : null;
	}
	return null;
}

/**
 * An instrument's control on its chain cell (2026-10-26): the pad its view
 * is known by, in each parameter's own range (the face reads and writes
 * through Live's min..max). The parameters are the views' own, read off the
 * running device when each view was built (the `*Params.ts` tables and the
 * views' constants): Operator's and Analog's filter, Wavetable's Osc 1 pad, Meld's oscillator pad (the engine its view shows),
 * Sampler's and Simpler's by name, Collision's first resonator, Electric's
 * hammer. `on` is the switch a gesture turns on first (a filter heard only
 * while on). An Instrument Rack is its first macro, named as the rack names
 * it. Omnisphere's ORB and Drift's filter are drawn by `InstrumentFace`.
 */
export interface InstrumentControl {
	kind: 'xy' | 'macro';
	title: string;
	/** A parameter by index, or by name (an index of -1 when only the name is known). */
	x: ParamRef;
	y?: ParamRef;
	/** Positions 0..1 shown before the device answers. */
	rest: [number, number];
	on?: ParamRef;
	/**
	 * The control as it stands for one device, where it follows something
	 * the device's view picks (Meld's pad follows the engine its view shows,
	 * 2026-11-06). Read through `instrumentControlFor`, inside a reactive
	 * scope, so the cell follows the pick.
	 */
	follow?: (devicePath: string) => InstrumentControl;
}

const byNameOnly = (name: string): ParamRef => ({ name, index: -1 });

/** Meld's pad for one engine: its Osc Shape across, Osc Tone up, its On the switch a touch turns on. */
function meldOscControl(engine: MeldEngine): InstrumentControl {
	const p = MELD_ENGINE[engine];
	return { kind: 'xy', title: `Osc ${engine}`, x: p.oscShape, y: p.oscTone, on: p.on, rest: [0, 0] };
}

/** An instrument's chain-cell control for one device: the table's entry, or what it follows on that device. */
export function instrumentControlFor(type: string, devicePath: string | undefined): InstrumentControl | undefined {
	const entry = INSTRUMENT_CONTROLS[type];
	return entry?.follow && devicePath ? entry.follow(devicePath) : entry;
}

export const INSTRUMENT_CONTROLS: Readonly<Record<string, InstrumentControl>> = {
	// OperatorCentralView: 165 'Filter On', 170 'Filter Freq', 171 'Filter Res'.
	operator: { kind: 'xy', title: 'Filter', x: { name: 'Filter Freq', index: 170 }, y: { name: 'Filter Res', index: 171 }, on: { name: 'Filter On', index: 165 }, rest: [1, 0] },
	// analogParams: 53 F1 On/Off, 57 F1 Freq, 59 F1 Resonance.
	analog: { kind: 'xy', title: 'Filter', x: 57, y: 59, on: 53, rest: [1, 0] },
	// WavetableCentralView OSC[1]'s pad: 1 on, 6 Effect 2 across, 4 wave position up.
	wavetable: { kind: 'xy', title: 'Osc 1', x: 6, y: 4, on: 1, rest: [0, 0.5] },
	// Meld's oscillator macros (meldParams MELD_ENGINE): the engine on, Osc Shape across, Osc Tone up,
	// of the engine the Meld view shows (meldEngineStore): A's 1 / 8 / 9 until B is picked, then 61 / 68 / 69.
	meld: { ...meldOscControl('A'), follow: (devicePath) => meldOscControl(meldEngineStore.engineOf(devicePath)) },
	// SamplerCentralView: 'F On', 'Filter Freq', 'Filter Res' (Simpler alike).
	sampler: { kind: 'xy', title: 'Filter', x: byNameOnly('Filter Freq'), y: byNameOnly('Filter Res'), on: byNameOnly('F On'), rest: [1, 0] },
	simpler: { kind: 'xy', title: 'Filter', x: byNameOnly('Filter Freq'), y: byNameOnly('Filter Res'), on: byNameOnly('F On'), rest: [1, 0] },
	// CollisionCentralView: 41 Res 1 decay, 45 material.
	collision: { kind: 'xy', title: 'Res 1', x: 41, y: 45, rest: [0.5, 0.5] },
	// ElectricCentralView: 8 hammer stiffness, 16 noise.
	electric: { kind: 'xy', title: 'Hammer', x: 8, y: 16, rest: [0.5, 0.5] },
	// An Instrument Rack's first macro, parameters[1].
	'instrument-rack': { kind: 'macro', title: 'Macro 1', x: 1, rest: [0, 0] }
};
