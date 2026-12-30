/**
 * Scene fixtures for the headless screenshot harness.
 *
 * A *scene* is a frozen snapshot of everything the UI needs to paint a
 * populated performance surface with no bridge, no Python surface and
 * no Ableton Live running:
 *
 *   {
 *     name:      string,
 *     version:   "3.4.0",          // negotiated protocol version
 *     generation: int,
 *     session:   { "<osc address>": [args...] },   // init-emit scalars
 *     treeArgs:  [ ...state/full tree args ],      // §3 record stream
 *     padRacks:  { "<rackPath>": { pads, chains } } // drum pads' chains (issue #491)
 *   }
 *
 * Two producers, one format:
 *
 * - `buildDefaultScene()` here synthesises a plausible nine-track
 *   looping set. Zero setup, works on any machine, but the values are
 *   invented.
 * - `scripts/shot/capture.mjs` records a *real* set off a running
 *   bridge into the same shape. Higher fidelity, needs a Mac + Live.
 *
 * `mock-surface.mjs` replays either one identically.
 *
 * Record layout is docs/reference/wire-protocol.md §3 — T/D/P/S/C tags
 * with fixed arity, depth-first. Keep this in lockstep with
 * `UI_SUPPORTED_VERSIONS` in `interface/src/lib/api/handlers/v3Handshake.ts`;
 * a T-record arity change breaks replay exactly like it breaks the
 * real surface.
 */

// JSON imports rather than `readFileSync`, so this module runs in a browser
// as well as in Node: the browser demo (`interface/src/lib/demo`) replays the
// same scene through the same engine as the screenshot harness.
import WAVETABLE_NAMES_JSON from './fixtures/wavetable-names.json' with { type: 'json' };
import HYBRID_IR_LISTS_JSON from './fixtures/hybrid-ir-lists.json' with { type: 'json' };
import FIXTURE_INDEX from './fixtures/data/places/index.json' with { type: 'json' };
import OPERATOR_DUMP from '../../docs/reference/instruments/dumps/Operator.json' with { type: 'json' };

export const PROTOCOL_VERSION = '3.13.0';

/**
 * Hybrid Reverb's IR names as Live lists them, read off the rig
 * (fixtures/hybrid-ir-lists.json): the two list properties answer from it,
 * and the mock re-sends a category's file names when the IR category is set.
 */
/** Wavetable's categories and their tables, as Live 12.4 lists them (measured 2026-10-22). */
export const WAVETABLE_NAMES = WAVETABLE_NAMES_JSON;

export const HYBRID_IR_LISTS = HYBRID_IR_LISTS_JSON;

/**
 * The feature switches a scene's bridge publishes when it names none
 * (`/bridge/features [json]`, general-release audit §7b): the rig's, every
 * switch on and answering, so a scene captured before the switches existed
 * draws what it always drew. The `general` and `totalmix-down` views
 * (views.mjs) override it.
 */
export const DEFAULT_FEATURES = Object.freeze({
	totalmix: Object.freeze({ enabled: true, available: true, reason: '' }),
	midiControllers: Object.freeze({ enabled: true, available: true, reason: '' }),
	expressionPedal: Object.freeze({ enabled: true, available: true, reason: '' }),
	menubar: Object.freeze({ enabled: true, available: true, reason: '' }),
	axHelper: Object.freeze({ enabled: true, available: true, reason: '' }),
	// Not a switch: every edition has the recorder; available once it says hello.
	captureRecorder: Object.freeze({ enabled: true, available: true, reason: '' })
});

/*
 * The library roots, from the fixture catalog the harness serves. They are
 * not decoration: the swap pill finds the recorded preset through that
 * index's alias rules, which are absolute paths under the instruments folder,
 * so a root that disagreed with them would put the scene's preset outside
 * every rule and the pill would draw "Not in the catalog". The config's
 * `paths.sidebarRoot` is a Mac's own now (constants.local.json), absent on a
 * clone; the fixture is tracked and holds its own.
 */
const SIDEBAR_ROOT = FIXTURE_INDEX.metadata.sidebarRoot.replace(/\/+$/, '');
const INSTRUMENTS_BASE = SIDEBAR_ROOT.slice(0, SIDEBAR_ROOT.lastIndexOf('/'));

/**
 * The preset the FM track's last load recorded — protocol 3.9.0's `preset`
 * field, which the instrument views' swap pill steps from.
 *
 * A path from before the Places (`<Vendor>/<Type>/…`), as a saved Set still
 * holds, so every capture of the pill also proves the alias map: it must reach
 * a Place the harness serves through `fixtures/data/places/index.json`'s alias
 * rules, or the pill draws "Not in the catalog". `fixtures/data/places/
 * synth.json` holds the leaf it lands in, and `shotFixtures.test.ts` holds the
 * two together. Before 2026-09-16 **no** scene
 * track set `preset` at all, so every one of the eleven states that draw this
 * pill photographed it reading "No preset recorded", disabled — the harness
 * could only ever show the control broken.
 *
 * On the FM track because the central tour swaps eight more instruments onto
 * that track in Operator's place (`instrumentSwapStates`), so one recorded
 * preset lights the pill in nine states. The Bass and Keys tracks deliberately
 * record none, which keeps the disabled branch photographed too.
 */
export const SCENE_PRESET = `${INSTRUMENTS_BASE}/Omni/Synth/Lead/Bright/Aurora Lead.adg`;

/**
 * The file behind the Guitar track's clips. `clip/sample` answered an empty
 * path until 2026-09-16, and an empty path is what `SlotCell` treats as
 * provisional and `useClipSwap` bails on — so the clip view's swap pill could
 * not mount at all, let alone reach a ranked list.
 */
export const SCENE_CLIP_FILE = `${SIDEBAR_ROOT}/Inst/Samples/Vocal/Takes/Slow Chime Bed.wav`;

/** Live's track colours, as the RGB ints that ride the T record. */
/* Live's own track-colour swatches (the picker's second row + greys), so a
   shot shows the colours a real set carries. The interface normalises them
   per skin exactly as it would Live's. */
const COLOR = {
	red: 0xff3636,
	orange: 0xf66c03,
	yellow: 0xfff034,
	green: 0x3dc300,
	cyan: 0x19e9ff,
	blue: 0x10a4ee,
	purple: 0x886ce4,
	pink: 0xff39d4,
	teal: 0x00bfaf,
	grey: 0xa9a9a9
};

/** Slot states per §3: 0 empty, 1 has clip, 2 playing, 3 recording. */
const SLOT = { empty: 0, hasClip: 1, playing: 2, recording: 3 };

/**
 * Device shorthand → param records. Deliberately small: the FX grid
 * paints names + normalised positions, so a handful of representative
 * params per device is enough to exercise layout without pretending to
 * mirror a real plugin's full surface.
 */
/**
 * Build Permute's 38-param vector (Device On first) from two patterns of up
 * to 16 steps, in the device's order: steps 9–16 of each lane come after
 * Temperature (ADR-443). A pattern shorter than 16 is filled with the
 * device defaults — mute steps on, pitch steps off.
 */
/**
 * Echo's parameter vector out to Dry Wet at 52. Names and LOM rails of the
 * indices the Echo tile and view read are the running device's (measured
 * 2026-09-14: all 0..1 but L 16th, 1..16); the rest are fillers that keep
 * those indices where the real device has them.
 */
/** The Guitar rack's macros as Live names them (2026-12-22), 0..127. */
function guitarRackParams() {
	const names = ['Gain', 'Spring', 'Trem Rate', 'Trem Amount', 'Room', 'Bass', 'Mid', 'Treble'];
	const values = [70, 30, 64, 50, 25, 63.5, 63.5, 63.5];
	return [['Device On', 'On', 0, 1, 1, ''], ...names.map((n, i) => [n, n, 0, 127, values[i], ''])];
}

function echoParams() {
	const p = Array.from({ length: 53 }, (_, i) => [`Param ${i}`, `P${i}`, 0, 1, 0, '']);
	p[0] = ['Device On', 'On', 0, 1, 1, ''];
	p[1] = ['L Sync', 'L Sync', 0, 1, 1, ''];
	p[2] = ['L Time', 'L Time', 0, 1, 0.4, ''];
	p[4] = ['L 16th', 'L 16th', 1, 16, 2, ''];
	p[16] = ['Feedback', 'Feedback', 0, 1, 0.42, ''];
	p[28] = ['Filter On', 'Filter', 0, 1, 1, ''];
	p[19] = ['Input Gain', 'Input Gain', 0, 1, 0.61, ''];
	p[20] = ['Output', 'Output', 0, 1, 0.45, ''];
	p[29] = ['HP Freq', 'HP Freq', 0, 1, 0.28, ''];
	p[30] = ['HP Res', 'HP Res', 0, 1, 0.26, ''];
	p[31] = ['LP Freq', 'LP Freq', 0, 1, 0.71, ''];
	p[32] = ['LP Res', 'LP Res', 0, 1, 0.3, ''];
	p[33] = ['LFO Wave', 'LFO Wave', 0, 5, 2, ''];
	p[34] = ['LFO Freq', 'LFO Freq', 0, 1, 0.64, ''];
	p[35] = ['LFO Sync', 'LFO Sync', 0, 1, 1, ''];
	p[36] = ['LFO Synced', 'LFO Synced', 0, 21, 17, ''];
	p[39] = ['Dly < Mod', 'Dly < Mod', 0, 1, 0.06, ''];
	p[40] = ['Flt < Mod', 'Flt < Mod', 0, 1, 0.55, ''];
	p[52] = ['Dry Wet', 'Dry Wet', 0, 1, 0.3, ''];
	return p;
}

export function permuteParams({ mute, pitch, muteLength = 8, pitchLength = 8, slices = [], sliceLength = 8, sliceRate = 6, sliceTemperature = 0, sliceOctaves = [], sliceRatchets = [] }) {
	const steps = (pattern, fill) => Array.from({ length: 16 }, (_, i) => pattern[i] ?? fill);
	const m = steps(mute, 1);
	const pt = steps(pitch, 0);
	const p = [['Device On', 'On', 0, 1, 1, '']];
	for (let i = 0; i < 8; i++) p.push([`Mute ${i + 1}`, `M${i + 1}`, 0, 1, m[i], '']);
	p.push(['Mute Length', 'M Len', 1, 16, muteLength, '']);
	p.push(['Mute Rate', 'M Rate', 0, 7, 3, '']);
	for (let i = 0; i < 8; i++) p.push([`Pitch ${i + 1}`, `P${i + 1}`, 0, 1, pt[i], '']);
	p.push(['Pitch Length', 'P Len', 1, 16, pitchLength, '']);
	p.push(['Pitch Rate', 'P Rate', 0, 7, 3, '']);
	p.push(['Chance', 'Chance', 0, 1, 0.35, '%']);
	p.push(['Temperature', 'Temp', 0, 1, 0.6, '']);
	for (let i = 8; i < 16; i++) p.push([`Mute ${i + 1}`, `M${i + 1}`, 0, 1, m[i], '']);
	for (let i = 8; i < 16; i++) p.push([`Pitch ${i + 1}`, `P${i + 1}`, 0, 1, pt[i], '']);
	for (let i = 0; i < 16; i++) p.push([`Slice ${i + 1}`, `S${i + 1}`, 0, 16, slices[i] ?? i + 1, '']);
	p.push(['Slice Length', 'S Len', 1, 16, sliceLength, '']);
	p.push(['Slice Rate', 'S Rate', 0, 7, sliceRate, '']);
	p.push(['Slice Temperature', 'S Temp', 0, 1, sliceTemperature, '']);
	for (let i = 0; i < 16; i++) p.push([`Slice Octave ${i + 1}`, `Oct ${i + 1}`, 0, 1, sliceOctaves[i] ?? 0, '']);
	for (let i = 0; i < 16; i++) p.push([`Slice Ratchet ${i + 1}`, `Slice Ratchet ${i + 1}`, 1, 4, sliceRatchets[i] ?? 1, '']);
	return p;
}

/**
 * Build Wavetable's parameter vector out to the highest index the UI
 * reads. Positional, for the same reason Permute's is:
 * `WavetableCentralView` addresses params by index (4/6 Osc 1, 9 Osc 2 On,
 * 12/14 Osc 2, 39/41 amp envelope), so a loose handful of plausible params
 * leaves every pad reading `undefined` and the view cannot be shot at all.
 *
 * Names, rails and defaults are the real ones, measured off
 * `Looping Presets/Instruments/Ableton/Synth/Ableton/Wavetable/Default.adv`
 * — the same artifact the view's own index map was measured from, so the
 * fixture and the component cannot drift apart on what index 9 means.
 * Stops at 88, Global Mod Amount: nothing above it is read.
 *
 * `osc2On` is a parameter of the fixture because it is the one state worth
 * photographing both ways — Wavetable ships with Osc 2 OFF, which is what
 * puts the second pad in its ghost.
 */
function wavetableParams({ osc2On = 0 } = {}) {
	const osc = (n, position, effect2, on) => [
		[`Osc ${n} On`, `O${n} On`, 0, 1, on, ''],
		[`Osc ${n} Transpose`, `O${n} Tr`, -24, 24, 0, 'st'],
		[`Osc ${n} Detune`, `O${n} Det`, -0.5, 0.5, 0, ''],
		[`Osc ${n} Position`, `O${n} Pos`, 0, 1, position, ''],
		// 0..1 with 0.5 at 0 %, as Live reports it (the .adv read -1..1).
		[`Osc ${n} Effect 1`, `O${n} Fx1`, 0, 1, 0.5, ''],
		[`Osc ${n} Effect 2`, `O${n} Fx2`, 0, 1, effect2, ''],
		[`Osc ${n} Pan`, `O${n} Pan`, -1, 1, 0, ''],
		[`Osc ${n} Gain`, `O${n} Gain`, 0, 1, 1, '']
	];
	const filter = (n, on, freq) => [
		[`Filter ${n} On`, `F${n} On`, 0, 1, on, ''],
		[`Filter ${n} Type`, `F${n} Type`, 0, 4, 0, ''],
		[`Filter ${n} Circuit LpHp`, `F${n} Circ`, 0, 4, 0, ''],
		[`Filter ${n} Circuit BpNoMo`, `F${n} BpNo`, 0, 1, 0, ''],
		[`Filter ${n} Slope`, `F${n} Slope`, 0, 1, 0, ''],
		// 0..1 on Live's log sweep (20 Hz..20.5 kHz) and 0..1 (0..125 %), as
		// the running device reports them; the .adv read Hz and 0..1.25.
		[`Filter ${n} Frequency`, `F${n} Freq`, 0, 1, freq, ''],
		[`Filter ${n} Resonance`, `F${n} Res`, 0, 1, 0.18, ''],
		[`Filter ${n} Drive`, `F${n} Drive`, 0, 24, 0, 'dB'],
		[`Filter ${n} Morph`, `F${n} Morph`, 0, 1, 0, '']
	];
	return [
		['Device On', 'On', 0, 1, 1, ''], //  0
		...osc(1, 0.31, 0.62, 1), //  1 ..  8
		...osc(2, 0.68, 0.4, osc2On), //  9 .. 16
		['Sub On', 'Sub On', 0, 1, 0, ''], // 17
		['Sub Tone', 'Sub Tone', 0, 1, 0, ''], // 18
		['Sub Gain', 'Sub Gain', 0, 1, 0.5, ''], // 19
		['Sub Transpose', 'Sub Tr', 0, 2, 1, ''], // 20
		...filter(1, 1, 0.68), // 21 .. 29
		...filter(2, 0, 0), // 30 .. 38
		// Amp envelope times are SECONDS on a 0..20 rail — the rail the view
		// normalizes its Time pad against.
		['Amp Attack', 'Att', 0, 20, 2.5, 's'], // 39
		['Amp Decay', 'Dec', 0.0015, 20, 0.42, 's'], // 40
		['Amp Release', 'Rel', 0.0015, 20, 8, 's'], // 41
		// 42 .. 88 as Live 12.4 reports them (device dump, 2026-10-22), so the
		// view's Sustain (45), Time (87, set off centre) and Global Mod Amount
		// (88) read a value. Live's own rails are 0..1 here, unlike the .adv's.
		['Amp A Slope', 'Amp A Slope', 0, 1, 0.5, ''], // 42
		['Amp D Slope', 'Amp D Slope', 0, 1, 0.75, ''], // 43
		['Amp R Slope', 'Amp R Slope', 0, 1, 0.75, ''], // 44
		['Amp Sustain', 'Amp Sustain', 0, 1, 0.707946, ''], // 45
		['Amp Loop Mode', 'Amp Loop Mode', 0, 2, 0, ''], // 46
		['Env 2 Attack', 'Env 2 Attack', 0, 1, 0.08409, ''], // 47
		['Env 2 Decay', 'Env 2 Decay', 0, 1, 0.415927, ''], // 48
		['Env 2 Release', 'Env 2 Release', 0, 1, 0.415927, ''], // 49
		['Env 2 A Slope', 'Env 2 A Slope', 0, 1, 0.5, ''], // 50
		['Env 2 D Slope', 'Env 2 D Slope', 0, 1, 0.75, ''], // 51
		['Env 2 R Slope', 'Env 2 R Slope', 0, 1, 0.75, ''], // 52
		['Env 2 Initial', 'Env 2 Initial', 0, 1, 0, ''], // 53
		['Env 2 Peak', 'Env 2 Peak', 0, 1, 1, ''], // 54
		['Env 2 Sustain', 'Env 2 Sustain', 0, 1, 0.5, ''], // 55
		['Env 2 Final', 'Env 2 Final', 0, 1, 0, ''], // 56
		['Env 2 Loop Mode', 'Env 2 Loop Mode', 0, 2, 0, ''], // 57
		['Env 3 Attack', 'Env 3 Attack', 0, 1, 0.08409, ''], // 58
		['Env 3 Decay', 'Env 3 Decay', 0, 1, 0.415927, ''], // 59
		['Env 3 Release', 'Env 3 Release', 0, 1, 0.415927, ''], // 60
		['Env 3 A Slope', 'Env 3 A Slope', 0, 1, 0.5, ''], // 61
		['Env 3 D Slope', 'Env 3 D Slope', 0, 1, 0.75, ''], // 62
		['Env 3 R Slope', 'Env 3 R Slope', 0, 1, 0.75, ''], // 63
		['Env 3 Initial', 'Env 3 Initial', 0, 1, 0, ''], // 64
		['Env 3 Peak', 'Env 3 Peak', 0, 1, 1, ''], // 65
		['Env 3 Sustain', 'Env 3 Sustain', 0, 1, 0.5, ''], // 66
		['Env 3 Final', 'Env 3 Final', 0, 1, 0, ''], // 67
		['Env 3 Loop Mode', 'Env 3 Loop Mode', 0, 2, 0, ''], // 68
		['LFO 1 Retrig On', 'LFO 1 Retrig On', 0, 1, 1, ''], // 69
		['LFO 1 Wave', 'LFO 1 Wave', 0, 4, 0, ''], // 70
		['LFO 1 Amount', 'LFO 1 Amount', 0, 1, 1, ''], // 71
		['LFO 1 Morph', 'LFO 1 Morph', 0, 1, 0.5, ''], // 72
		['LFO 1 Offset', 'LFO 1 Offset', 0, 1, 0, ''], // 73
		['LFO 1 Sync', 'LFO 1 Sync', 0, 1, 0, ''], // 74
		['LFO 1 Freq', 'LFO 1 Freq', 0, 1, 0.320789, ''], // 75
		['LFO 1 Synced', 'LFO 1 Synced', 0, 21, 15, ''], // 76
		['LFO 1 Attack', 'LFO 1 Attack', 0, 1, 0, ''], // 77
		['LFO 2 Retrig On', 'LFO 2 Retrig On', 0, 1, 1, ''], // 78
		['LFO 2 Wave', 'LFO 2 Wave', 0, 4, 0, ''], // 79
		['LFO 2 Amount', 'LFO 2 Amount', 0, 1, 1, ''], // 80
		['LFO 2 Morph', 'LFO 2 Morph', 0, 1, 0.5, ''], // 81
		['LFO 2 Offset', 'LFO 2 Offset', 0, 1, 0, ''], // 82
		['LFO 2 Sync', 'LFO 2 Sync', 0, 1, 0, ''], // 83
		['LFO 2 Freq', 'LFO 2 Freq', 0, 1, 0.320789, ''], // 84
		['LFO 2 Synced', 'LFO 2 Synced', 0, 21, 15, ''], // 85
		['LFO 2 Attack', 'LFO 2 Attack', 0, 1, 0, ''], // 86
		['Time', 'Time', 0, 1, 0.62, ''], // 87
		['Global Mod Amount', 'Global Mod Amount', 0, 1, 0.5, ''] // 88
	];
}

/**
 * Build Drift's parameter vector out to the highest index the UI reads.
 * Positional, like Permute's and Wavetable's and for the same reason:
 * `DriftCentralView` addresses params by index (1/2 filter, 20-26 the two
 * oscillators, 29/30 gains, 33/34 noise, 35/37 amp times, 60 drift depth),
 * so a short handful of plausible params leaves every control reading
 * `undefined` and the view cannot be shot at all.
 *
 * Names, rails and defaults measured off
 * `User Library/Defaults/Instruments/Drift.adv`. Drift has no nested
 * container elements, so the flat scan is sound and document order is LOM
 * order with Device On at 0. A few values are nudged off their stored
 * defaults so the capture reads as a live patch instead of a pile of
 * extremes (Live ships Drift with the filter wide open, osc 2 silent and
 * noise at zero): filter 3200 Hz / res 0.35, osc gains 0.9 and 0.6, noise
 * 0.25, amp attack 0.4 s and release 2.5 s.
 */
export function driftParams({ osc2On = 1 } = {}) {
	const p = [
		['On', 'On', 0, 1, 1, ''], // 0
		// 1-4 as the running Live reports them (device dump,
		// docs/reference/instruments/Drift.md): 0..1 rails on log sweeps,
		// not the .adv's Hz. Set off the ends so the filter pad shows both dots.
		['LP Freq', 'LP Freq', 0, 1, 0.68, ''], // 1
		['LP Res', 'LP Res', 0, 1, 0.35, ''], // 2
		['LP Type', 'LP Type', 0, 1, 0, ''], // 3
		['HP Freq', 'HP Freq', 0, 1, 0.3, ''], // 4
		['Filter Tracking', 'Filter Track', 0, 1, 0, ''], // 5
		['Filter Mod Amount1', 'Filter Mod A', -1, 1, 0.8, ''], // 6
		['Filter Mod Amount2', 'Filter Mod A', -1, 1, 0.15, ''], // 7
		['Filter Osc Through1', 'Filter Osc T', 0, 1, 1, ''], // 8
		['Filter Osc Through2', 'Filter Osc T', 0, 1, 1, ''], // 9
		['Filter Noise Through', 'Filter Noise', 0, 1, 1, ''], // 10
		['Lfo Mode', 'Lfo Mode', 0, 3, 0, ''], // 11
		['Lfo Rate', 'Lfo Rate', 0.17, 1700, 0.4, ''], // 12
		['Lfo Ratio', 'Lfo Ratio', 0.25, 16, 1, ''], // 13
		['Lfo Time', 'Lfo Time', 0.1, 60, 1.0, ''], // 14
		['Lfo Synced Rate', 'Lfo Sync Rat', 0, 21, 15, ''], // 15
		['Lfo Amount', 'Lfo Amt', 0, 1, 1, ''], // 16
		['Lfo Shape', 'Lfo Shape', 0, 8, 0, ''], // 17
		['Lfo Mod Amount', 'Lfo Mod Amt', -1, 1, 0, ''], // 18
		['Lfo Retrigger', 'Lfo Retrig', 0, 1, 0, ''], // 19
		['Osc1 Type', 'Osc1 Type', 0, 6, 4, ''], // 20
		['Osc1 Shape', 'Osc1 Shape', 0, 1, 0, ''], // 21
		['Osc1 Transpose', 'Osc1 Transp', -2, 3, 0, ''], // 22
		['Osc1 Shape Mod', 'Osc1 Shape M', -1, 1, 0.05, ''], // 23
		['Osc2 Type', 'Osc2 Type', 0, 4, 0, ''], // 24
		['Osc2 Detune', 'Osc2 Det', -7, 7, 0, ''], // 25
		['Osc2 Transpose', 'Osc2 Transp', -3, 2, -1, ''], // 26
		['Pitch Modulation Amount1', 'Pch Mod Amt1', -1, 1, 0, ''], // 27
		['Pitch Modulation Amount2', 'Pch Mod Amt2', -1, 1, 0, ''], // 28
		['Mixer Osc Gain1', 'Mix Osc Gain', 0, 1.995268, 0.9, ''], // 29
		['Mixer Osc Gain2', 'Mix Osc Gain', 0, 1.995268, 0.6, ''], // 30
		['Mixer Osc On1', 'Mix Osc On1', 0, 1, 1, ''], // 31
		['Mixer Osc On2', 'Mix Osc On2', 0, 1, 1, ''], // 32
		['Mixer Noise Level', 'Mix Noise Le', 0, 1.995268, 0.25, ''], // 33
		['Mixer Noise On', 'Mix Noise On', 0, 1, 1, ''], // 34
		['Envelope1 Attack', 'Env1 Att', 0, 60, 0.4, ''], // 35
		['Envelope1 Decay', 'Env1 Dec', 0.005, 60, 0.6, ''], // 36
		['Envelope1 Release', 'Env1 Rel', 0.01, 60, 2.5, ''], // 37
		['Envelope1 Sustain', 'Env1 Sus', 0, 1, 1, ''], // 38
		['Envelope2 Attack', 'Env2 Att', 0, 60, 0.001, ''], // 39
		['Envelope2 Decay', 'Env2 Dec', 0.005, 60, 0.6, ''], // 40
		['Envelope2 Release', 'Env2 Rel', 0.01, 60, 0.6, ''], // 41
		['Envelope2 Sustain', 'Env2 Sus', 0, 1, 0.2, ''], // 42
		['Cycling Envelope Mode', 'Cyc Env Mode', 0, 3, 0, ''], // 43
		['Cycling Envelope Rate', 'Cyc Env Rate', 0.17, 1700, 4.999999, ''], // 44
		['Cycling Envelope Ratio', 'Cyc Env Rati', 0.25, 16, 1, ''], // 45
		['Cycling Envelope Time', 'Cyc Env Time', 0.1, 60, 1.0, ''], // 46
		['Cycling Envelope Synced Rate', 'Cyc Env Sync', 0, 21, 15, ''], // 47
		['Cycling Envelope Mid Point', 'Cyc Env Mid', 0, 1, 0.5, ''], // 48
		['Cycling Envelope Hold', 'Cyc Env Hold', 0, 1, 0, ''], // 49
		['Modulation Matrix Amount1', 'Mod Mtx Amt1', -1, 1, 0.8, ''], // 50
		['Modulation Matrix Amount2', 'Mod Mtx Amt2', -1, 1, 0, ''], // 51
		['Modulation Matrix Amount3', 'Mod Mtx Amt3', -1, 1, 0, ''], // 52
		['Global Vol Vel Mod', 'Gbl Vol Vel', 0, 1, 0.5, ''], // 53
		['Global Reset Osc Phase', 'Gbl Reset Os', 0, 1, 0, ''], // 54
		['Global Envelope2 Mode', 'Gbl Env2 Mod', 0, 1, 0, ''], // 55
		['Global Poly Voice Depth', 'Gbl Poly Voi', 0, 1, 0, ''], // 56
		['Global Stereo Voice Depth', 'Gbl Stereo V', 0, 1, 0.1, ''], // 57
		['Global Unison Voice Depth', 'Gbl Unison V', 0, 1, 0.05, ''], // 58
		['Global Mono Voice Depth', 'Gbl Mono Voi', 0, 1, 0, ''], // 59
		['Global Drift Depth', 'Gbl Drift De', 0, 1, 0.072, ''], // 60
	];
	// 32 = Mixer_OscillatorOn2. Both oscillators ship ON, so a ghosted
	// oscillator card is a state a fixture has to ask for.
	p[32][4] = osc2On;
	return p;
}

/**
 * Permute is a Max for Live device, so Live reports it under the M4L
 * class rather than its own name — and `useTinySequencer` matches on that
 * class before it will read a step. Everything else can keep the
 * name-derived default.
 */
// Not to be confused with `NATIVE_DEVICE_NAMES` in
// `DeviceLoadComponent.py`, which points the OTHER way — class → display
// name, the name Live inserts a device by —
// and has no fallback because most of its rows are unrecoverable from the
// class string. This one falls back (see `deviceClassName` below), so a row
// is needed only where Live's class differs from the name's letters; rows
// that agree with the fallback, such as `Glue Compressor` → `GlueCompressor`,
// are inert. A row added on the assumption that every device needs one is a
// no-op, which is a confusing thing to debug in either direction.
const DEVICE_CLASS_NAMES = {
	Permute: 'MxDeviceAudioEffect',
	// The master rack is matched on CLASS, not name: `MasterRackControl`
	// and `audioEffectRackByPath` both look for AudioEffectGroupDevice.
	// Name-derived would give "Mastering" and neither would find it.
	Mastering: 'AudioEffectGroupDevice',
	// Wavetable's LOM class. `identifyInstrumentType` matches on the class,
	// not the name, so the name-derived default ('Wavetable') sent the
	// central view to the default fallback instead of WavetableCentralView.
	Wavetable: 'InstrumentVector',
	// The Drum Rack's LOM class. The name-derived default ('DrumRack') is not
	// an instrument class `findInstrumentInDeviceList` knows, so the Drums
	// track opened on the clip view and DrumRackCentralView — the one view a
	// drum track lands on after a load — could not be shot at all.
	'Drum-Rack': 'DrumGroupDevice',
	// The second fixture kit (below): a Drum Rack too, with Simpler pads.
	'32 Pad Kit Jazz': 'DrumGroupDevice',
	// The third: a Drum Rack whose pads are nested Instrument Racks.
	'Ethnic Drums': 'DrumGroupDevice',
	// The fourth: a Sampler kit.
	'50s Autumn': 'DrumGroupDevice',
	// Simpler's LOM class. Name-derived ('Simpler') is no instrument class, so
	// the Texture strip drew the generic note instead of the Simpler mark.
	Simpler: 'OriginalSimpler',
	// The classes Live reports for the app's own effect presets — the
	// `expectedClassName` column of `devicePresets.ts`, each verified on
	// the rig: the Reverb preset is a Hybrid Reverb saved as "Reverb",
	// Auto Filter and Chorus are the Live 12 rewrites, Utility is a
	// StereoGain, Variation a Beat Repeat, Tremolo an AU plugin. An FX-grid
	// tile matched on class AND name until ADR-478 (type first since), so
	// with the name-derived defaults every fixture Reverb and Filter tile read ghost while the track
	// plainly carried one — found 2026-09-10 by measuring the Jazz track's
	// Reverb label against its Delay's. A pad load (below) names its
	// device after the tile (a file load after the file), so this is also
	// what makes a loaded pad effect complete its tile.
	'Auto Filter': 'AutoFilter2',
	'Channel EQ': 'ChannelEq',
	Chorus: 'Chorus2',
	Compressor: 'Compressor2',
	'Glue Compressor': 'GlueCompressor',
	Phaser: 'PhaserNew',
	Redux: 'Redux2',
	Shifter: 'Shifter',
	Reverb: 'Hybrid',
	'Auto Pan Legacy': 'AutoPan',
	'Auto Pan-Tremolo': 'AutoPan2',
	'EQ Eight': 'Eq8',
	// The Bass Amp is a rack, and the Bass tile's `bass` slot matches
	// it on name AND class — without the entry the Bass panel reads ghost
	// on every shot and its reorder arrows (which need a resolved device)
	// can never be photographed.
	'Bass Amp': 'AudioEffectGroupDevice',
	// The Octave panel's slot (Chorus view) is a Max device, matched the same way.
	Octave: 'MxDeviceAudioEffect',
	// GlitchLoop too: a Max audio effect, matched by class and name.
	GlitchLoop: 'MxDeviceAudioEffect',
	'Pitch Hack': 'MxDeviceAudioEffect',
	// So is the Tone Shaper's (EQ view).
	"Ben's Adaptive Tone Shaper": 'MxDeviceAudioEffect',
	// The Guitar rack is an Audio Effect Rack; without the entry its slot
	// reads ghost and the Pedal view's Guitar section draws nothing live.
	Guitar: 'AudioEffectGroupDevice',
	Guitar: 'AudioEffectGroupDevice',
	Utility: 'StereoGain',
	Variation: 'BeatRepeat',
	// The MIDI effects, so a pad load of one is typed 4 and placed before
	// the instrument the way the surface places it.
	Arpeggiator: 'MidiArpeggiator',
	Chord: 'MidiChord',
	Random: 'MidiRandom',
	Velocity: 'MidiVelocity',
	// A Max MIDI effect, so its class says `Mx…`, not `Midi…` — which is
	// why the type test below reads the whole class name rather than its
	// prefix. (The surface itself never guesses: it reads Live's own
	// `Device.type`.)
	'Note Chance': 'MxDeviceMidiEffect'
};

/** The class Live reports for a device of this name — the table above, else the name's letters. */
export function deviceClassName(name) {
	return DEVICE_CLASS_NAMES[name] ?? name.replace(/[^A-Za-z]/g, '');
}

/**
 * A `vm.members` census as the surface emits it (ADR-428, Milestone 1b):
 * the JSON string a Drum Rack consumer parses to decide its mode and
 * each control's state. `functions` counts member PARAMETERS per
 * function (fx1 is ten per DrumCell pad, fx2 nine, the rest one) and how
 * many of them are macro-held.
 */
function vmMembers({ padCount, padClasses, hasMacroMappings, mappedMacros = [], family, functions, macros = [], pitchMacro = null, pads = [] }) {
	return JSON.stringify({ family, functions, hasMacroMappings, macros, mappedMacros, padClasses, padCount, pads, pitchMacro });
}

/**
 * The census's pad list (2026-09-08): `{note, name, class}` per populated
 * pad in note order, the way the surface reads it off `DrumPad.name` —
 * what DrumPadGrid draws. Names are a kit's usual drum voices, cycled.
 */
const PAD_VOICES = [
	'Kick', 'Rim', 'Snare', 'Clap', 'Snare 2', 'Tom Lo', 'Hat Cl', 'Tom Mid',
	'Hat Ped', 'Tom Hi', 'Hat Op', 'Tom Hi 2', 'Crash', 'Tom Top', 'Ride', 'China',
	'Cowbell', 'Crash 2', 'Vibra', 'Ride 2', 'Bongo Hi', 'Bongo Lo', 'Conga Mt', 'Conga Op',
	'Conga Lo', 'Timb Hi', 'Timb Lo', 'Agogo Hi', 'Agogo Lo', 'Cabasa', 'Maracas', 'Whistle'
];
// Chain colours the way a kit-maker paints them: one colour per voice
// family, cycled — kicks olive, snares white, hats teal, toms amber, the
// rest violet (RGB ints, Live's own convention; measured on the Croydon
// kit: kick 0x85961f, snare 0xffffff).
const PAD_COLORS = [0x85961f, 0x85961f, 0xffffff, 0xffffff, 0xffffff, 0xe2a63b, 0x3fb8b0, 0xe2a63b,
	0x3fb8b0, 0xe2a63b, 0x3fb8b0, 0xe2a63b, 0xa066d0, 0xe2a63b, 0xa066d0, 0xa066d0];
function kitPads(first, count, className) {
	return Array.from({ length: count }, (_, i) => ({
		note: first + i,
		name: PAD_VOICES[i % PAD_VOICES.length],
		class: className,
		color: PAD_COLORS[i % PAD_COLORS.length]
	}));
}

/**
 * ` 606 + 808` as an UNMAPPED kit: 24 DrumCell pads, every function
 * fully live — the shape the library is heading for. Answers the Drums
 * track by name (PROPERTY_DEFAULTS below).
 */
const DRUMCELL_KIT_MEMBERS = vmMembers({
	padCount: 24,
	padClasses: { DrumCell: 24 },
	pads: kitPads(36, 24, 'DrumCell'),
	hasMacroMappings: false,
	family: true,
	functions: {
		fx1: { members: 240, held: 0 },
		fx2: { members: 216, held: 0 },
		fxType: { members: 24, held: 0 },
		pitch: { members: 24, held: 0 },
		attack: { members: 24, held: 0 },
		decay: { members: 24, held: 0 },
		release: { members: 0, held: 0 },
		start: { members: 24, held: 0 },
		sustain: { members: 0, held: 0 },
		oscAmount: { members: 0, held: 0 },
		oscCoarse: { members: 0, held: 0 },
		pitchEnvAmount: { members: 0, held: 0 },
		pitchEnvAttack: { members: 0, held: 0 },
		spread: { members: 0, held: 0 },
		// One `Volume` per cell (2026-09-08).
		gain: { members: 24, held: 0 },
		// The switch AND the amount, like oscAmount (2026-09-09).
		filterFreq: { members: 48, held: 0 },
		filterRes: { members: 24, held: 0 }
	}
});

/**
 * `32 Pad Kit Jazz` as Live ships it (still mapped): 31 Simpler pads and
 * one Sampler, macro 1 = Transpose and macro 2 = Release driving every
 * pad. One pad carries an Eq8 after its Simpler — the surface skips the
 * effect and still counts the pad, which is why the census reads 31
 * Simplers and not 30. The rack's macros are mapped, so the view shows
 * one slider per mapped macro — Transpose and Release — and none of its
 * own controls (user's decision, 2026-09-29).
 *
 * The census still carries the per-function counts a fuller profile
 * would use (start 31/0, attack/decay 32/0, fx 0).
 *
 * The per-device property answers are what the surface would cold-read
 * on this kit: `null` for the three FX functions (no member → nil).
 */
const JAZZ_KIT_MEMBERS = vmMembers({
	padCount: 32,
	padClasses: { OriginalSimpler: 31, MultiSampler: 1 },
	pads: [...kitPads(36, 31, 'OriginalSimpler'), { note: 67, name: 'Brush Swirl', class: 'MultiSampler' }],
	hasMacroMappings: true,
	mappedMacros: [1, 2],
	family: false,
	functions: {
		fx1: { members: 0, held: 0 },
		fx2: { members: 0, held: 0 },
		fxType: { members: 0, held: 0 },
		pitch: { members: 32, held: 31 },
		attack: { members: 32, held: 0 },
		decay: { members: 32, held: 0 },
		// Macro 2 = Release drives every pad's Ve Release on the shipped kit.
		release: { members: 32, held: 32 },
		start: { members: 31, held: 0 },
		// The one Sampler pad is the 43-parameter variant: its Osc and
		// Pitch-envelope sections list only their switches.
		sustain: { members: 32, held: 0 },
		oscAmount: { members: 1, held: 0 },
		oscCoarse: { members: 0, held: 0 },
		pitchEnvAmount: { members: 1, held: 0 },
		pitchEnvAttack: { members: 0, held: 0 },
		spread: { members: 32, held: 0 },
		// Every Simpler and the Sampler pad name it `Volume`, all free.
		gain: { members: 32, held: 0 },
		filterFreq: { members: 64, held: 0 },
		filterRes: { members: 32, held: 0 }
	}
});

const JAZZ_KIT_PROPERTIES = Object.freeze({
	'vm.members': JAZZ_KIT_MEMBERS,
	// 38, not 36: this track has no clip playing, so the grid draws the
	// selected pad and nothing else (2026-09-09) — and 38 is the pad whose
	// `vm.pad.38.*` rows this fixture answers, which is what makes the
	// documented `--hold '.pad-tile[data-note="38"]'` capture work here.
	'vm.selectedPad': 38,
	'vm.pad.38.attack': 0.31,
	'vm.pad.38.release': 0.42,
	'vm.pad.38.pitch': 5,
	'vm.fx1': null,
	'vm.fx2': null,
	'vm.fxType': null,
	'vm.attack': 0.08,
	'vm.decay': 0.58,
	'vm.release': 0.8,
	'vm.start': 0.12,
	'vm.pitch': 0,
	'vm.gain': 0.55,
	'vm.pad.38.gain': 0.68,
	'vm.filterFreq': 0.44,
	'vm.filterRes': 0.6
});

/**
 * `Ethnic Drums` as the rig reads it (2026-09-07): 32 pads, every one a
 * nested Instrument Rack around two Sampler chains, each rack carrying
 * the macros Attack / Release / Transpose / Osc / Pitch Attack / Pitch
 * Amount / Room (the Drum Rack's own macros wear the same names but are
 * unmapped — Live itself cannot drive them). None of the seven functions
 * has a member on it; the pad racks' macros are what the view controls
 * (`rack-macros` profile): a slider per name, "Pitch Attack" + "Pitch
 * Amount" paired into a Pitch XY pad, each writing `vm.macro.<name>`.
 * The Transpose macro is the kit's pitch member (`pitchMacro`), so the
 * Trnsp slider stands in its place, in semitones, and pitch reads live
 * on all 32 pads; Room reaches 20 of the 32 pads to show the coverage
 * badge.
 */
const ETHNIC_KIT_MEMBERS = vmMembers({
	padCount: 32,
	padClasses: { InstrumentGroupDevice: 32 },
	pads: kitPads(36, 32, 'InstrumentGroupDevice'),
	hasMacroMappings: false,
	family: false,
	functions: {
		fx1: { members: 0, held: 0 },
		fx2: { members: 0, held: 0 },
		fxType: { members: 0, held: 0 },
		pitch: { members: 32, held: 0 },
		attack: { members: 0, held: 0 },
		decay: { members: 0, held: 0 },
		release: { members: 0, held: 0 },
		start: { members: 0, held: 0 },
		sustain: { members: 0, held: 0 },
		oscAmount: { members: 0, held: 0 },
		oscCoarse: { members: 0, held: 0 },
		pitchEnvAmount: { members: 0, held: 0 },
		pitchEnvAttack: { members: 0, held: 0 },
		spread: { members: 0, held: 0 },
		// The pads' own CHAIN volumes — the only level a nested-rack kit
		// exposes, and the one fixed function it answers besides pitch.
		gain: { members: 32, held: 0 }
	},
	macros: [
		{ name: 'Attack', members: 32, held: 0 },
		{ name: 'Release', members: 32, held: 0 },
		{ name: 'Transpose', members: 32, held: 0 },
		{ name: 'Osc', members: 32, held: 0 },
		{ name: 'Pitch Attack', members: 32, held: 0 },
		{ name: 'Pitch Amount', members: 32, held: 0 },
		{ name: 'Room', members: 20, held: 0 }
	],
	pitchMacro: 'Transpose'
});

const ETHNIC_KIT_PROPERTIES = Object.freeze({
	'vm.members': ETHNIC_KIT_MEMBERS,
	'vm.selectedPad': 36,
	'vm.pad.38.macro.Attack': 0.66,
	'vm.pad.38.macro.Osc': 0.2,
	'vm.pad.38.pitch': -12,
	// The pad's own chain volume — the nested-rack kit's gain member.
	'vm.pad.38.gain': 0.8,
	'vm.gain': 0.62,
	'vm.fx1': null,
	'vm.fx2': null,
	'vm.fxType': null,
	'vm.attack': null,
	'vm.decay': null,
	'vm.start': null,
	'vm.pitch': -7,
	'vm.macro.Attack': 0.18,
	'vm.macro.Release': 0.55,
	'vm.macro.Transpose': 0.5,
	'vm.macro.Osc': 0.72,
	'vm.macro.Pitch Attack': 0.35,
	'vm.macro.Pitch Amount': 0.64,
	'vm.macro.Room': 0.4
});

/**
 * `50s Autumn` unmapped: 32 Sampler pads, so the Drum Rack view shows the
 * Sampler row (`sampler` profile, 2026-09-07) — Osc, Pitch-envelope and
 * Time pads, Decay / Sustain / Spread sliders and Trnsp, every control
 * fanned out to each pad's Sampler by name. Every section is on, as on
 * the rig's `50s Autumn Brushes` (108 parameters per pad): the switch
 * and the amount both count, so an amount function reads 64 members.
 */
const AUTUMN_KIT_MEMBERS = vmMembers({
	padCount: 32,
	padClasses: { MultiSampler: 32 },
	pads: kitPads(36, 32, 'MultiSampler'),
	hasMacroMappings: false,
	family: false,
	functions: {
		fx1: { members: 0, held: 0 },
		fx2: { members: 0, held: 0 },
		fxType: { members: 0, held: 0 },
		pitch: { members: 32, held: 0 },
		attack: { members: 32, held: 0 },
		decay: { members: 32, held: 0 },
		release: { members: 32, held: 0 },
		start: { members: 0, held: 0 },
		sustain: { members: 32, held: 0 },
		oscAmount: { members: 64, held: 0 },
		oscCoarse: { members: 32, held: 0 },
		pitchEnvAmount: { members: 64, held: 0 },
		pitchEnvAttack: { members: 32, held: 0 },
		spread: { members: 32, held: 0 },
		selector: { members: 32, held: 0 },
		// One `Volume` per Sampler, -36..36 dB (2026-09-08).
		gain: { members: 32, held: 0 },
		filterFreq: { members: 64, held: 0 },
		filterRes: { members: 32, held: 0 }
	}
});

/**
 * The rig's `80s Drum Synth Kit`, unwrapped (ADR-574): sixteen Drum Synth
 * pads, so the Drum Rack view shows the Drum Synth row. The kit has the
 * three functions every kit has plus Drum Synth's own four and no filter;
 * the surface lists those four only on a kit that has them. Each pad's own
 * sound (its type, its model, the model's knobs and switch) is a pad row,
 * answered here for the kick on 36 (Kick 90x: Attack, Bend) and the hat on
 * 42 (HiHat TR: Attack, Noise and its Type switch).
 */
const DRUM_SYNTH_PAD_NAMES = ['Kick 90x', 'Rim TR', 'Snare TR', 'Clap TR', 'Snare Modal', 'Tom 80x', 'HiHat TR', 'Tom 80x',
	'HiHat Digi', 'Tom 90x', 'Spark', 'Bongo', 'Cymbal TR', 'Cow TR', 'Cymbal RH', 'FM'];
const DRUM_SYNTH_KIT_MEMBERS = vmMembers({
	padCount: 16,
	padClasses: { DrumSynth: 16 },
	pads: kitPads(36, 16, 'DrumSynth').map((pad, i) => ({ ...pad, name: DRUM_SYNTH_PAD_NAMES[i] })),
	hasMacroMappings: false,
	family: false,
	functions: {
		pitch: { members: 16, held: 0 },
		decay: { members: 16, held: 0 },
		gain: { members: 16, held: 0 },
		color: { members: 16, held: 0 },
		volMod: { members: 16, held: 0 },
		timbreMod: { members: 16, held: 0 }
	}
});

export const DRUM_SYNTH_KIT_DEVICE = Object.freeze({
	name: '80s Drum Synth Kit',
	className: 'DrumGroupDevice',
	properties: Object.freeze({
		'vm.members': DRUM_SYNTH_KIT_MEMBERS,
		'vm.selectedPad': 36,
		'vm.pitch': 0,
		'vm.gain': 0.75,
		'vm.decay': 0.35,
		'vm.color': 0.55,
		'vm.volMod': 0.3,
		'vm.timbreMod': 0.62,
		'vm.pad.36.pitch': 3,
		'vm.pad.36.gain': 0.8,
		'vm.pad.36.decay': 0.12,
		'vm.pad.36.color': 0.47,
		'vm.pad.36.volMod': 0.3,
		'vm.pad.36.timbreMod': 0.5,
		'vm.pad.36.sound': 1,
		'vm.pad.36.voice1': 0.02,
		'vm.pad.36.voice2': 0.32,
		'vm.pad.36.voice3': null,
		'vm.pad.36.voiceMode': null,
		'vm.pad.42.pitch': -6,
		'vm.pad.42.gain': 0.7,
		'vm.pad.42.decay': 0.5,
		'vm.pad.42.color': 0.6,
		'vm.pad.42.volMod': 0.4,
		'vm.pad.42.timbreMod': 0.5,
		'vm.pad.42.sound': 8,
		'vm.pad.42.voice1': 0.3,
		'vm.pad.42.voice2': 0.7,
		'vm.pad.42.voice3': null,
		'vm.pad.42.voiceMode': 1
	})
});

const AUTUMN_KIT_PROPERTIES = Object.freeze({
	'vm.members': AUTUMN_KIT_MEMBERS,
	'vm.selectedPad': 36,
	'vm.pad.38.decay': 0.9,
	'vm.pad.38.attack': 0.05,
	'vm.pad.38.pitch': 3,
	'vm.fx1': null,
	'vm.fx2': null,
	'vm.fxType': null,
	'vm.attack': 0.2,
	'vm.decay': 0.58,
	'vm.release': 0.66,
	'vm.start': null,
	'vm.pitch': 3,
	'vm.sustain': 1,
	'vm.oscAmount': 0.3,
	'vm.oscCoarse': 0.06,
	'vm.pitchEnvAmount': 0.75,
	'vm.pitchEnvAttack': 0.72,
	'vm.spread': 0.25,
	'vm.selector': 0.4,
	'vm.gain': 0.46,
	'vm.pad.38.gain': 0.3,
	'vm.filterFreq': 0.8,
	'vm.filterRes': 0.15
});

// An instrument's parameters as the rig's Live lists them, at Live's defaults
// (docs/reference/instruments/dumps, measured 2026-10-27).
const INSTRUMENT_DUMPS = { Operator: OPERATOR_DUMP };
function referenceParams(instrument) {
	const dump = INSTRUMENT_DUMPS[instrument];
	return dump.parameters.map((p) => [p.name, p.original_name ?? p.name, p.min, p.max, p.value, '']);
}

const DEVICE_PARAMS = {
	// Bound by name since ADR-487: without Live's own list the panel draws ghosts.
	Operator: referenceParams('Operator'),
	// Permute is the one device here whose params are read for their
	// INDEX, not their name: `useTinySequencer` / `sequencerStore` address
	// steps positionally (1..8 mute, 9 mute length, 11..18 pitch, 19 pitch
	// length — see the layout comment in sequencerStore). A loose handful
	// of plausible params leaves every step reading `undefined`, which
	// renders the strip's ghost row rather than a real sequencer, so the
	// mini-sequencer could not be shot at all. Full vector it is.
	Permute: permuteParams({
		mute: [1, 1, 0, 1, 1, 1, 0, 1],
		pitch: [0, 0, 1, 0, 0, 1, 0, 0]
	}),
	// Read off the running device (2026-10-07). Amount up, a lows boost and a
	// highs cut, the hi-mids moved down, ECO on, so every control reads
	// off its rest.
	"Ben's Adaptive Tone Shaper": [
		['Device On', 'Device On', 0, 1, 1, ''],
		['Amount', 'Amount', 0, 10, 6.5, ''],
		['Lows', 'Lows', -10, 10, 3, ''],
		['Lo-mids', 'Lo-mids', -10, 10, 0, ''],
		['Hi-mids', 'Hi-mids', -10, 10, -1.5, ''],
		['Highs', 'Highs', -10, 10, -4, ''],
		['Latency', 'Latency', 0, 1, 1, ''],
		['Quality', 'Quality', 0, 1, 1, ''],
		['Lows Hz', 'Lows Hz', 27, 350, 100, 'Hz'],
		['Lo-mids Hz', 'Lo-mids Hz', 62, 1000, 350, 'Hz'],
		['Hi-mids Hz', 'Hi-mids Hz', 750, 10000, 2200, 'Hz'],
		['Highs Hz', 'Highs Hz', 2500, 20000, 6300, 'Hz']
	],
	'Auto Filter': [
		['Frequency', 'Freq', 20, 20000, 8400, 'Hz'],
		['Resonance', 'Res', 0, 1, 0.28, ''],
		['LFO Amount', 'LFO', 0, 1, 0.12, '']
	],
	// Read off the running Live (13b28, 2026-12-01, device_dump.js): the full
	// vector at Live's defaults, Threshold pulled down so the curve bends.
	// It was four made-up params with Threshold first, so the chain read
	// -18.5 as Device On and drew the Compressor switched off.
	Compressor: [
		['Device On', 'Device On', 0, 1, 1, ''], //  0
		['Threshold', 'Threshold', 0, 1, 0.55, ''],
		['Ratio', 'Ratio', 0, 1, 0.75, ''],
		['Expansion Ratio', 'Expansion Ratio', 1, 2, 1.15, ''],
		['Attack', 'Attack', 0, 1, 0.4, ''],
		['Release', 'Release', 0, 1, 0.157, ''], //  5
		['Auto Release On/Off', 'Auto Release On/Off', 0, 1, 0, ''],
		['Output', 'Output', -36, 36, 0, ''],
		['Makeup', 'Makeup', 0, 1, 0, ''],
		['Dry/Wet', 'Dry/Wet', 0, 1, 1, ''],
		['Model', 'Model', 0, 2, 1, ''], // 10
		['Env Mode', 'Env Mode', 0, 1, 1, ''],
		['Knee', 'Knee', 0, 18, 6, ''],
		['LookAhead', 'LookAhead', 0, 2, 0, ''],
		['S/C Listen', 'S/C Listen', 0, 1, 0, ''],
		['S/C EQ On', 'S/C EQ On', 0, 1, 0, ''], // 15
		['S/C EQ Type', 'S/C EQ Type', 0, 5, 3, ''],
		['S/C EQ Freq', 'S/C EQ Freq', 0, 1, 0.158, ''],
		['S/C EQ Q', 'S/C EQ Q', 0, 1, 0.409, ''],
		['S/C EQ Gain', 'S/C EQ Gain', -15, 15, 0, ''],
		['S/C On', 'S/C On', 0, 1, 0, ''], // 20
		['S/C Gain', 'S/C Gain', 0, 1, 0.4, ''],
		['S/C Mix', 'S/C Mix', 0, 1, 1, '']
	],
	// The Hybrid Reverb, read by INDEX (hybridReverbParams.ts): the full
	// vector as the rig reported it 2026-10-02 (a Quartz on the Guitar track).
	Reverb: [
		['Device On', 'Device On', 0, 1, 1, ''],
		['Predelay Sync', 'Predelay Sync', 0, 1, 0, ''],
		['Predelay', 'Predelay', 0, 1, 0.165425, ''],
		['Predelay 16th', 'Predelay 16th', 0, 16, 2, ''],
		['Predelay FB', 'Predelay FB', 0, 1, 0, ''],
		['Predel. FB 16th', 'Predel. FB 16th', 0, 1, 0, ''],
		['Algo Type', 'Algo Type', 0, 4, 1, ''],
		['Algo Delay', 'Algo Delay', 0, 1, 0, ''],
		['Freeze', 'Freeze', 0, 1, 0, ''],
		['Freeze In', 'Freeze In', 0, 1, 0, ''],
		['Decay', 'Decay', 0, 1, 0.517857, ''],
		['Size', 'Size', 0, 1, 0.5, ''],
		['Damping', 'Damping', 0, 1, 0.5, ''],
		['Diffusion', 'Diffusion', 0, 1, 1, ''],
		['Modulation', 'Modulation', 0, 1, 0.5, ''],
		['DH Shape', 'DH Shape', 0, 1, 0.5, ''],
		['DH BassMult', 'DH BassMult', 0, 1, 0.5, ''],
		['DH Bass X', 'DH Bass X', 0, 1, 0.674953, ''],
		['Sh Shimmer', 'Sh Shimmer', 0, 1, 0.5, ''],
		['Sh Pitch Shift', 'Sh Pitch Shift', 0, 1, 1, ''],
		['Ti Tide', 'Ti Tide', 0, 1, 0.5, ''],
		['Ti Rate', 'Ti Rate', 0, 29, 22, ''],
		['Ti Waveform', 'Ti Waveform', 0, 1, 0.5, ''],
		['Ti Phase', 'Ti Phase', 0, 1, 0.5, ''],
		['Qz Low Damp', 'Qz Low Damp', 0, 1, 0.5, ''],
		['Qz Distance', 'Qz Distance', 0, 1, 0.5, ''],
		['Pr High Mult', 'Pr High Mult', 0, 1, 0.588592, ''],
		['Pr Low Mult', 'Pr Low Mult', 0, 1, 0.588592, ''],
		['Pr X Over', 'Pr X Over', 0, 1, 0.264455, ''],
		['Pr Sixth', 'Pr Sixth', 0, 1, 0, ''],
		['Pr Seventh', 'Pr Seventh', 0, 1, 0, ''],
		['EQ On', 'EQ On', 0, 1, 1, ''],
		['EQ Pre Algo', 'EQ Pre Algo', 0, 1, 0, ''],
		['EQ Lo Type', 'EQ Lo Type', 0, 1, 0, ''],
		['EQ Lo Freq', 'EQ Lo Freq', 0, 1, 0.260081, ''],
		['EQ Lo Gain', 'EQ Lo Gain', 0, 1, 0.5, ''],
		['EQ Lo Slope', 'EQ Lo Slope', 0, 9, 2, ''],
		['EQ Peak 1 Freq', 'EQ Peak 1 Freq', 0, 1, 0.514689, ''],
		['EQ Peak 1 Gain', 'EQ Peak 1 Gain', 0, 1, 0.5, ''],
		['EQ Peak 1 Q', 'EQ Peak 1 Q', 0, 1, 0.155668, ''],
		['EQ Peak 2 Freq', 'EQ Peak 2 Freq', 0, 1, 0.62502, ''],
		['EQ Peak 2 Gain', 'EQ Peak 2 Gain', 0, 1, 0.5, ''],
		['EQ Peak 2 Q', 'EQ Peak 2 Q', 0, 1, 0.155668, ''],
		['EQ Hi Type', 'EQ Hi Type', 0, 1, 1, ''],
		['EQ Hi Freq', 'EQ Hi Freq', 0, 1, 0.799313, ''],
		['EQ Hi Gain', 'EQ Hi Gain', 0, 1, 0.5, ''],
		['EQ Hi Slope', 'EQ Hi Slope', 0, 9, 4, ''],
		['Send Gain', 'Send Gain', 0, 1, 1, ''],
		['Routing', 'Routing', 0, 3, 2, ''],
		['Blend', 'Blend', 0, 1, 1, ''],
		['Vintage', 'Vintage', 0, 4, 0, ''],
		['Width', 'Width', 0, 1, 0.5, ''],
		['Bass Mono', 'Bass Mono', 0, 1, 0, ''],
		['Dry/Wet', 'Dry/Wet', 0, 1, 0.31082, '']
	],
	// Echo is read by INDEX (1 Sync, 2 L Time, 4 L 16th, 16 Feedback, 19/20
	// Input/Output, 29-32 the HP/LP filter, 33-36 + 39/40 the LFO, 52 Dry Wet), so
	// the vector runs out to 52 with plausible fillers between.
	Echo: echoParams(),
	// The Tremolo slot's Auto Pan Legacy, read by INDEX (autoPanParams.ts):
	// the full vector as the rig reported it 2026-10-01.
	'Auto Pan Legacy': [
		['Device On', 'On', 0, 1, 1, ''],
		['LFO Type', 'LFO Type', 0, 1, 1, ''],
		['Amount', 'Amount', 0, 1, 0.6, ''],
		['Frequency', 'Freq', 0, 1, 0.5, ''],
		['Sync Rate', 'Rate', 0, 21, 6, ''],
		['Phase', 'Phase', 0, 360, 0, ''],
		['Spin', 'Spin', 0, 0.5, 0, ''],
		['Stereo Mode', 'Stereo', 0, 1, 0, ''],
		['Offset', 'Offset', 0, 360, 0, ''],
		['Waveform', 'Wave', 0, 3, 0, ''],
		['Shape', 'Shape', 0, 1, 0, ''],
		['Width (Random)', 'Width', 0, 1, 0, ''],
		['Invert', 'Invert', 0, 1, 0, '']
	],
	Saturator: [
		['Drive', 'Drive', 0, 36, 8.5, 'dB'],
		['Output', 'Out', -36, 36, -1.5, 'dB']
	],
	// The Max device really does carry exactly these two, in this order:
	// its one `live.dial` plus the Device On every device has. The view
	// addresses Chance by INDEX (1), so the pair has to be listed.
	// The Octave pitch shifter's first three, as the running device names them.
	Octave: [
		['Device On', 'On', 0, 1, 1, ''],
		['Semitones', 'Semitones', -12, 12, 12, ''],
		['Mix', 'Mix', 0, 100, 50, '%']
	],
	// Pitch Hack's eight, as dumped off the running Live (2026-10-15).
	'Pitch Hack': [
		['Device On', 'On', 0, 1, 1, ''],
		['Cents', 'Cents', -99, 99, 12, 'ct'],
		['Dry / Wet', 'Dry / Wet', 0, 100, 60, '%'],
		['Coarse', 'Coarse', -36, 36, 12, 'st'],
		['Level', 'Level', -96, 0, -6, 'dB'],
		['Rate', 'Rate', 0, 23, 13, ''],
		['Recycle', 'Recycle', 0, 95, 40, '%'],
		['Reverse', 'Reverse', 0, 100, 75, '%'],
		['Int Var', 'Int Var', 0, 24, 5, 'st']
	],
	'Note Chance': [
		['Device On', 'On', 0, 1, 1, ''],
		['Chance', 'Chance', 0, 100, 72, '%']
	],
	Wavetable: wavetableParams(),
	Drift: driftParams(),
	// A Drum Rack's params are its macros, 0-127 and indexed from 1 (param 0
	// is the rack's on/off). Names as the pipeline family really has them
	// (` 606 + 808`, read from Live 2026-09-07): only macros 1 and 2 carry a
	// meaningful name, and `identifyInstrumentTypeAsync` routes to
	// `DrumRackCentralView` only when those two are literally FX1 / FX2
	// (anything else is read as a Komplete Kontrol mapping). The view no
	// longer reads the macros at all — its seven controls are the `vm.*`
	// virtual-macro properties (ADR-428), answered from PROPERTY_DEFAULTS
	// below — but the vector is what a captured scene would carry.
	'Drum-Rack': [
		['Device On', 'On', 0, 1, 1, ''], //  0
		['FX1', 'FX1', 0, 127, 0, ''], //  1
		['FX2', 'FX2', 0, 127, 63.5, ''], //  2
		['Macro 3', 'Macro 3', 0, 127, 0, ''], //  3
		['Macro 4', 'Macro 4', 0, 127, 63.5, ''], //  4
		['Kick', 'Kick', 0, 127, 107.95, ''], //  5
		['Snare', 'Snare', 0, 127, 107.95, ''], //  6
		['Hihat', 'Hihat', 0, 127, 107.95, ''], //  7
		['Perc', 'Perc', 0, 127, 107.95, ''], //  8
		['Macro 9', 'Macro 9', 0, 127, 85, ''], //  9
		['Macro 10', 'Macro 10', 0, 127, 127, ''], // 10
		['Macro 11', 'Macro 11', 0, 127, 0, ''] // 11
	],
	// The Jazz kit's macros, as the kit file names them: only the first
	// two carry a name (Transpose, Release — the two Live maps), the rest
	// are stock. Nothing in the virtual-macro view reads them; they are
	// here so the rack is the one the census describes, and so the macro
	// grid (which does read them) has something honest to show if a
	// scene ever routes this kit there.
	'32 Pad Kit Jazz': [
		['Device On', 'On', 0, 1, 1, ''], //  0
		['Transpose', 'Transpose', 0, 127, 63.5, ''], //  1
		['Release', 'Release', 0, 127, 63.5, ''], //  2
		...[3, 4, 5, 6, 7, 8].map((n) => [`Macro ${n}`, `Macro ${n}`, 0, 127, 0, ''])
	],
	// Macros read 0-127 and index from 1 — param 0 is the rack's on/off,
	// which is why `buildMacroLayout` starts at 1. Four named macros and
	// no filler: the unnamed rest of a real rack come through as
	// `Macro 5`… and are skipped by name, so omitting them is the same
	// picture with less wire.
	Mastering: [
		['Device On', 'On', 0, 1, 1, ''],
		['Glue', 'Glue', 0, 127, 78, ''],
		['Air', 'Air', 0, 127, 44, ''],
		['Width', 'Width', 0, 127, 96, ''],
		['Push', 'Push', 0, 127, 32, '']
	],
	Simpler: [
		['Start', 'Start', 0, 1, 0, '%'],
		['Filter Freq', 'Freq', 20, 20000, 12000, 'Hz'],
		['Volume', 'Vol', 0, 1, 0.78, '']
	]
};

/**
 * The synthetic set. Each entry becomes one T record plus its device
 * subtree and eight clip slots.
 *
 * `clips` is a sparse map of slotIndex → clip descriptor, so the grid
 * gets the ragged look of a real looping session rather than a filled
 * rectangle.
 */
const DEFAULT_TRACKS = [
	{
		name: 'Drums',
		color: COLOR.red,
		kind: 'midi',
		arm: 0,
		volume: 0.88,
		// Protocol 3.7.0 role: what a real drum load records, and what
		// mounts the Drum Buss rail beside the Drum Rack view (ADR-424).
		role: 'drum',
		// Pad 50 — one of the pads the playing clip draws — carries an Echo
		// on its own chain (issue #491): hold it and the grid's Echo tile
		// reads active while every other tile reads ghost.
		// The Tone Shaper is here so the EQ view (shot on this, the default
		// track) photographs its graph live: handles off their rests, and a
		// frame (`toneShaperFrames`) for the spectrum and the curve.
		devices: [{ name: 'Drum-Rack', padChains: { 50: ['Echo'] } }, 'Compressor', 'Auto Pan Legacy', "Ben's Adaptive Tone Shaper"],
		clips: {
			0: { name: 'Kick 4/4', length: 4, state: SLOT.playing },
			1: { name: 'Break A', length: 8 },
			2: { name: 'Break B', length: 8 }
		}
	},
	{
		name: 'Bass',
		color: COLOR.orange,
		kind: 'midi',
		arm: 0,
		volume: 0.81,
		// A 16-step mute row beside a pitch row at the default 8 (ADR-443):
		// the Permute view's two lengths side by side, half-width cells above
		// full-width ones.
		devices: [
			'Wavetable',
			{
				name: 'Permute',
				params: permuteParams({
					mute: [1, 1, 0, 1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 0, 0],
					pitch: [0, 0, 1, 0, 0, 1, 0, 0],
					muteLength: 16,
					slices: [1, 2, 7, 0, 5, 4, 3, 8],
					sliceTemperature: 0.35,
					sliceOctaves: [0, 1, 0, 0, 1, 0, 0, 1],
					sliceRatchets: [1, 1, 2, 1, 1, 1, 4, 3]
				})
			},
			'Saturator'
		],
		clips: {
			0: { name: 'Root Pulse', length: 4, state: SLOT.playing },
			1: { name: 'Walk', length: 8 }
		}
	},
	{
		name: 'Keys',
		color: COLOR.yellow,
		kind: 'midi',
		arm: 1,
		volume: 0.76,
		// Pitch row is inert here — every pitch step off, so Permute never
		// transposes. Its row should read as switched off, independently of
		// the mute row beside it.
		// Keys carries Drift rather than a fourth Wavetable — it is the only
		// track that can photograph DriftCentralView, and the scene had no
		// Drift at all before 2026-09-02.
		devices: [
			'Drift',
			{ name: 'Permute', params: permuteParams({ mute: [1, 0, 1, 1, 0, 1, 1, 1], pitch: [0, 0, 0, 0, 0, 0, 0, 0] }) },
			'Reverb'
		],
		clips: {
			0: { name: 'Chords I', length: 8, state: SLOT.playing },
			2: { name: 'Chords II', length: 8 }
		}
	},
	{
		name: 'Guitar',
		color: COLOR.green,
		kind: 'audio',
		arm: 1,
		volume: 0.7,
		// The Guitar rack carries its own macro names, so
		// the Pedal view's Guitar section (Spring, Tremolo pad, Room) can be shot.
		devices: ['Octave', 'Auto Filter', 'Echo', 'Bass Amp', { name: 'Guitar', params: guitarRackParams() }],
		clips: {
			0: { name: 'Loop 1', length: 8, state: SLOT.recording }
		}
	},
	{
		name: 'Vox',
		color: COLOR.cyan,
		kind: 'audio',
		arm: 0,
		volume: 0.74,
		devices: ['Compressor', 'Reverb', 'Echo'],
		clips: {
			1: { name: 'Verse', length: 16 },
			3: { name: 'Harm', length: 16 }
		}
	},
	{
		name: 'Pad',
		color: COLOR.blue,
		kind: 'midi',
		mute: 1,
		volume: 0.62,
		// Pad is the ghost-state Drift: osc 2 switched off, so DriftCentralView's
		// second oscillator card can be photographed dimmed. Keys carries the
		// ordinary both-on Drift. (Wavetable's two states live on Bass and Lead.)
		devices: [{ name: 'Drift', params: driftParams({ osc2On: 0 }) }, 'Reverb'],
		clips: { 0: { name: 'Swell', length: 16 } }
	},
	{
		name: 'Lead',
		color: COLOR.purple,
		kind: 'midi',
		solo: 0,
		volume: 0.69,
		// The mirror image: every mute step ON means Permute never mutes, so
		// the mute row is the inert one and the pitch row is live.
		//
		// This is also the ONE track whose Wavetable has Osc 2 switched on.
		// Wavetable ships with it off, so every other Wavetable here shows
		// WavetableCentralView's second pad in its ghost; shoot Lead to see
		// the live state, Bass to see the ghost. Keeping both in the fixture
		// means neither needs a scene edit to photograph.
		devices: [
			{ name: 'Wavetable', params: wavetableParams({ osc2On: 1 }) },
			{ name: 'Permute', params: permuteParams({ mute: [1, 1, 1, 1, 1, 1, 1, 1], pitch: [1, 0, 0, 1, 0, 1, 0, 0] }) },
			'Echo'
		],
		clips: { 2: { name: 'Hook', length: 8 } }
	},
	{
		name: 'Texture',
		color: COLOR.pink,
		kind: 'audio',
		volume: 0.55,
		devices: ['Simpler', 'Auto Filter', 'Reverb'],
		clips: { 1: { name: 'Field', length: 32, state: SLOT.playing } }
	},
	{
		// The second Drum Rack (ADR-428, Milestone 1b): a still-mapped
		// Simpler kit, so the Drum Rack view can be photographed with its
		// FX controls dimmed and Trnsp held — states the DrumCell kit on
		// Drums never shows. Last in the roster so every existing track
		// keeps its index.
		name: 'Jazz',
		color: COLOR.teal,
		kind: 'midi',
		arm: 0,
		volume: 0.8,
		role: 'drum',
		// Pad 38 — Live's selected pad here, so the grid draws it — carries
		// a Reverb of its own (issue #491), the pad the documented
		// `--hold '.pad-tile[data-note="38"]'` and pane recipes use, and
		// since ADR-435 a Permute of its own after it: the tile wears the
		// pad's step strip, and holding the pad makes the strip's Permute
		// section and the Permute view that pad's.
		devices: [{ name: '32 Pad Kit Jazz', properties: JAZZ_KIT_PROPERTIES, padChains: { 38: ['Reverb', 'Permute'] } }, 'Reverb'],
		clips: {
			0: { name: 'Brushes', length: 8 },
			2: { name: 'Ride', length: 8 }
		}
	},
	{
		// The third Drum Rack (2026-09-07): a kit of nested Instrument
		// Racks, so the `rack-macros` profile — one control per pad-rack
		// macro name — can be photographed. After Jazz, same reason.
		name: 'Ethnic',
		color: COLOR.pink,
		kind: 'midi',
		arm: 0,
		volume: 0.8,
		role: 'drum',
		// A Reverb, not the rig's Permute: the harness clicks the strip's centre,
		// and a Permute row there opens the sequencer view instead of the kit's.
		devices: [{ name: 'Ethnic Drums', properties: ETHNIC_KIT_PROPERTIES }, 'Reverb'],
		clips: {
			1: { name: 'Dhol', length: 16 }
		}
	},
	{
		// The fourth Drum Rack (2026-09-07): a Sampler kit, for the
		// `sampler` profile. After Ethnic, same reason.
		name: 'Autumn',
		color: COLOR.yellow,
		kind: 'midi',
		arm: 0,
		volume: 0.8,
		role: 'drum',
		devices: [{ name: '50s Autumn', properties: AUTUMN_KIT_PROPERTIES }, 'Reverb'],
		clips: {
			0: { name: 'Brushes', length: 8 }
		}
	},
	{
		// The ONLY track that can photograph OperatorCentralView — the scene
		// could not reach it at all before 2026-09-12, which is how its amp
		// envelope came to be rebuilt with no capture to check the layout
		// against. It is LAST on purpose: every shot recipe and the README
		// name tracks by index (8 Jazz, 9 Ethnic, 10 Autumn), so a track
		// inserted anywhere else would silently repoint all of them.
		//
		// MIDI, because fx1 is the instrument-slider split only on a MIDI
		// track — an audio track replaces that whole column with the clip's
		// pitch (ADR-383), so an Operator on one is unreachable from the
		// grid. That is what the first attempt here got wrong.
		name: 'FM',
		color: COLOR.purple,
		kind: 'midi',
		arm: 0,
		volume: 0.68,
		// ...and the only track carrying a Drum Buss (2026-09-12), so
		// DrumBussCentralView's controls can be photographed LIVE and a
		// scrub shot proves a write rather than a ghost load. On this track
		// rather than Drums, where it would light the Drum tile in every
		// existing Drum Rack capture.
		devices: ['Operator', 'Drum Buss', 'Reverb'],
		// Protocol 3.9.0's `preset` — see SCENE_PRESET. The only track that
		// records one, which is what lets the swap pill draw a name instead of
		// "No preset recorded".
		preset: SCENE_PRESET,
		clips: {
			1: { name: 'Bell', length: 8 }
		}
	}
];

/** A rack's parameters: Device On, then sixteen macros, the named ones first. */
function rackParams(macros, { on = 1 } = {}) {
	const out = [['Device On', 'Device On', 0, 1, on, '']];
	for (let i = 0; i < 16; i++) {
		const [name, value] = macros[i] ?? [`Macro ${i + 1}`, 0];
		out.push([name, name, 0, 127, value, '']);
	}
	return out;
}

/**
 * The chain the `chain` tour puts on the Lead track (index 6): every case
 * the chain overview has to show — the instrument, Permute, two Auto
 * Filters (one renamed, as a preset dragged in from Live's browser is),
 * the app's own Echo and Reverb, two of the performer's racks (one
 * switched off) and a plug-in the app has no view for.
 */
export const CHAIN_DEMO_TRACK = 6;
/** A stand-in Omnisphere: the 36 parameters the rig reports (track 2, 2026-11-29), names and values as measured. */
export const OMNISPHERE_STANDIN = {
	name: 'Omnisphere',
	className: 'AuPluginDevice',
	params: [
		['Device On', 'Device On', 0, 1, 1, ''],
		['1 Global Vib Rate', '1 Global Vib Rate', 0, 1, 0.5, ''],
		['1 Global Vib Depth', '1 Global Vib Depth', 0, 1, 0, ''],
		['1 Global Filt Cut', '1 Global Filt Cut', 0, 1, 0.115, ''],
		['1 Global Filt Res', '1 Global Filt Res', 0, 1, 0, ''],
		['1 Global Filt Env', '1 Global Filt Env', 0, 1, 1, ''],
		['1 Global Uni Detune', '1 Global Uni Detune', 0, 1, 0.1152, ''],
		['1 Global Uni Amount', '1 Global Uni Amount', 0, 1, 0, ''],
		['1 Global Amp Env Atk', '1 Global Amp Env Atk', 0, 1, 0.1628, ''],
		['1 Global Amp Env Dcy', '1 Global Amp Env Dcy', 0, 1, 0.3934, ''],
		['1 Global Amp Env Sus', '1 Global Amp Env Sus', 0, 1, 0, ''],
		['1 Global Amp Env Rls', '1 Global Amp Env Rls', 0, 1, 0.3639, ''],
		['1 Global Amp Env Vel', '1 Global Amp Env Vel', 0, 1, 0.755, ''],
		['1 Global Flt Env Atk', '1 Global Flt Env Atk', 0, 1, 0, ''],
		['1 Global Flt Env Dcy', '1 Global Flt Env Dcy', 0, 1, 0.3871, ''],
		['1 Global Flt Env Sus', '1 Global Flt Env Sus', 0, 1, 0.1129, ''],
		['1 Global Flt Env Rls', '1 Global Flt Env Rls', 0, 1, 0.2903, ''],
		['1 Global Flt Env Vel', '1 Global Flt Env Vel', 0, 1, 1, ''],
		['1 Global Ambi Amount', '1 Global Ambi Amount', 0, 1, 0.5735, ''],
		['1 Global Ambi Length', '1 Global Ambi Length', 0, 1, 0.5, ''],
		['1 Global Tone Lo', '1 Global Tone Lo', 0, 1, 0.5, ''],
		['1 Global Tone Mid', '1 Global Tone Mid', 0, 1, 0.5, ''],
		['1 Global Tone Hi', '1 Global Tone Hi', 0, 1, 0.5, ''],
		['1 Global Limiter', '1 Global Limiter', 0, 1, 0, ''],
		['1 Bypass All Effects', '1 Bypass All Effects', 0, 1, 0, ''],
		['1 Orb Angle', '1 Orb Angle', 0, 1, 0, ''],
		['1 Orb Radius', '1 Orb Radius', 0, 1, 0, ''],
		['1 Glide Time', '1 Glide Time', 0, 1, 0, ''],
		['1 A Shape', '1 A Shape', 0, 1, 0, ''],
		['1 B Shape', '1 B Shape', 0, 1, 0, ''],
		['1 C Shape', '1 C Shape', 0, 1, 0, ''],
		['1 D Shape', '1 D Shape', 0, 1, 0, ''],
		['1 A Timbre', '1 A Timbre', 0, 1, 0.5, ''],
		['1 B Timbre', '1 B Timbre', 0, 1, 0.5, ''],
		['1 C Timbre', '1 C Timbre', 0, 1, 0.5, ''],
		['1 D Timbre', '1 D Timbre', 0, 1, 0.5, '']
	]
};

/** A Permute running all sixteen steps of both lanes: what wraps in a narrow chain cell. */
export const PERMUTE_16_DEVICE = {
	name: 'Permute',
	params: permuteParams({
		mute: [1, 1, 0, 1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1],
		pitch: [1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0],
		muteLength: 16,
		pitchLength: 16
	})
};

export const CHAIN_DEMO_DEVICES = [
	{ name: 'Wavetable', params: wavetableParams({ osc2On: 1 }) },
	{ name: 'Permute', params: permuteParams({ mute: [1, 1, 1, 1, 1, 1, 1, 1], pitch: [1, 0, 0, 1, 0, 1, 0, 0] }) },
	{ name: 'Wobble', like: 'Auto Filter' },
	'Auto Filter',
	'Echo',
	{
		name: 'Dub Space',
		className: 'AudioEffectGroupDevice',
		params: rackParams([['Send', 96], ['Feedback', 70], ['Tone', 48], ['Wobble', 30], ['Size', 110], ['Decay', 84], ['Duck', 40], ['Mix', 64], ['Width', 90], ['Pre-Delay', 20], ['Shimmer', 55], ['Output', 100]]),
		// Twelve macros visible in Live: more than its cell holds.
		properties: { visible_macro_count: 12, variations: '{"count":3,"selected":1}' },
		// Its chains (ADR-529), for the unfold shots.
		chains: [
			{ name: 'Dry', color: 0x8a8a8a, devices: [] },
			{ name: 'Echoes', color: 0x1aa6b7, volume: 0.62, devices: ['Echo', 'Auto Filter', { name: 'Grime', className: 'AudioEffectGroupDevice', params: rackParams([['Drive', 64], ['Tone', 80]]), chains: [{ name: 'Crush', devices: ['Saturator'] }] }] },
			{ name: 'Space', color: 0xb46ad1, mute: true, devices: ['Reverb', { name: 'Mystery', className: 'MxDeviceAudioEffect', params: [['Device On', 'Device On', 0, 1, 1, ''], ['Amount', 'Amount', 0, 1, 0.4, '']] }] }
		]
	},
	'Reverb',
	{ name: 'Grit', className: 'AudioEffectGroupDevice', params: rackParams([['Drive', 90], ['Crush', 20], ['Tone', 70], ['Mix', 100]], { on: 0 }), properties: { visible_macro_count: 4, macro_switches: '{"2":["Off","On"]}' } },
	{
		name: 'Supermassive',
		className: 'AuPluginDevice',
		params: [
			['Device On', 'Device On', 0, 1, 1, ''],
			['Mix', 'Mix', 0, 1, 0.42, ''],
			['Delay', 'Delay', 0, 1, 0.6, ''],
			['Feedback', 'Feedback', 0, 1, 0.55, ''],
			['Density', 'Density', 0, 1, 0.3, ''],
			['Width', 'Width', 0, 1, 0.8, ''],
			['Mod Rate', 'Mod Rate', 0, 1, 0.2, '']
		]
	}
];

const SLOTS_PER_TRACK = 8;

/**
 * Push one T record. Field order and arity are §3's, protocol 3.9.0:
 * 15 fields after the tag.
 */
function pushTrack(args, trackPath, t) {
	args.push(
		'T',
		trackPath,
		t.name,
		t.color ?? COLOR.grey,
		t.mute ?? 0,
		t.solo ?? 0,
		t.arm ?? 0,
		t.kind === 'midi' ? 1 : 0, // hasMidiInput
		t.kind === 'audio' ? 1 : 0, // hasAudioInput
		t.hasArrangementClips ?? 0,
		t.volume ?? 0.85,
		t.isFoldable ?? 0,
		t.foldState ?? 0,
		t.groupTrackIndex ?? -1,
		// Protocol 3.7.0 — the persisted rail. A scene can set it to
		// shoot the Drum Buss rail without depending on the machine's
		// generated catalogs being present.
		t.role ?? '',
		// Protocol 3.9.0 (ADR-439) — the preset the last prepare load
		// recorded, which the instrument views' swap control steps from.
		t.preset ?? ''
	);
}

/** One D record and its P records, the way §3 lays them out. */
function pushDeviceRecords(args, devicePath, name, className, params) {
	args.push('D', devicePath, name, className);
	params.forEach(([paramName, displayName, min, max, value, unit], paramIndex) => {
		args.push('P', `${devicePath}/params/${paramIndex}`, paramName, displayName, min, max, value, unit);
	});
}

/**
 * Swap one device of a built scene for another, in place: its D record's
 * name and class and, when `params` is given, its P records. The tour uses
 * it to reach instrument views the default scene has no track for — each
 * goes on the FM track in Operator's place. Without `params` the device
 * keeps the old one's, so a view that binds by name draws ghosted, which
 * is fine for what the tour measures (layout). Returns the scene.
 */
export function swapDevice(scene, devicePath, { name, className, params, properties }) {
	if (properties) scene.deviceProperties = { ...scene.deviceProperties, [devicePath]: properties };
	const args = scene.treeArgs;
	const at = args.findIndex((v, k) => v === 'D' && args[k + 1] === devicePath);
	if (at < 0) throw new Error(`swapDevice: no device record at ${devicePath}`);
	const cls = className ?? deviceClassName(name);
	if (!params) {
		args[at + 2] = name;
		args[at + 3] = cls;
		return scene;
	}
	let end = at + 4;
	while (args[end] === 'P' && String(args[end + 1]).startsWith(`${devicePath}/params/`)) end += 8;
	const records = [];
	pushDeviceRecords(records, devicePath, name, cls, params);
	args.splice(at, end - at, ...records);
	return scene;
}

/**
 * Replace one track's devices in a built scene: its D and P records, in
 * place, from a `devices` list in `DEFAULT_TRACKS`' form. A tour state's
 * `scenePatch` uses it to shoot a chain the default scene does not carry.
 * Returns the scene.
 */
export function setTrackDevices(scene, trackIndex, devices) {
	const args = scene.treeArgs;
	const prefix = `tracks/${trackIndex}/devices/`;
	let at = args.findIndex((v, k) => v === 'D' && String(args[k + 1]).startsWith(prefix));
	if (at < 0) throw new Error(`setTrackDevices: no device records on tracks/${trackIndex}`);
	let end = at;
	for (;;) {
		if (args[end] === 'D' && String(args[end + 1]).startsWith(prefix)) end += 4;
		else if (args[end] === 'P' && String(args[end + 1]).startsWith(prefix)) end += 8;
		else break;
	}
	const records = [];
	pushDevices(records, `tracks/${trackIndex}`, devices, (scene.deviceProperties ??= {}), (scene.padRacks ??= {}));
	args.splice(at, end - at, ...records);
	return scene;
}

function pushDevices(args, trackPath, deviceNames, deviceProperties = {}, padRacks = {}, rackChains = RACK_CHAINS) {
	deviceNames.forEach((entry, deviceIndex) => {
		// A device is either a bare name or `{ name, params, properties,
		// padChains }` — the object form lets one track's copy of a device
		// differ from another's, which is what makes a Permute with a dead
		// pitch row shootable next to one with a live it, and one Drum
		// Rack's `vm.members` census differ from another's. `properties`
		// are the mock's per-device `property/subscribe` answers (a side
		// table, not tree records — §3 carries no property values).
		const name = typeof entry === 'string' ? entry : entry.name;
		const devicePath = `${trackPath}/devices/${deviceIndex}`;
		// `className` names a device the way Live does when its name is not
		// its type's (a preset dragged in keeps the preset's name); `like`
		// borrows another device's parameters (`{ name: 'Wobble', like:
		// 'Auto Filter' }`).
		const className = (typeof entry !== 'string' && entry.className) || deviceClassName(entry.like ?? name);
		if (typeof entry !== 'string' && entry.properties) {
			deviceProperties[devicePath] = { ...entry.properties };
		}
		const params = (typeof entry === 'string' ? null : entry.params) ?? DEVICE_PARAMS[entry.like ?? name] ?? [];
		pushDeviceRecords(args, devicePath, name, className, params);
		// A rack's chains (ADR-529): `chains: [{ name, color, mute, devices }]`,
		// answered as its `chain_devices` row and a `rack-chain` bundle.
		if (typeof entry !== 'string' && entry.chains) registerRackChains(rackChains, devicePath, entry.chains);

		// Every Drum Rack gets a pad table (issue #491): its census's pads,
		// each with the instrument the census names for it, plus whatever
		// effects `padChains` puts after it — `{ 38: ['Reverb'] }` is a
		// Reverb at chain index 1 behind pad 38's instrument. The mock
		// answers `vm.padFx` and `vm.padChain.<note>` from this table and
		// grows it on a pad-targeted `device/load`.
		if (className === 'DrumGroupDevice') {
			const census = JSON.parse(
				(typeof entry !== 'string' && entry.properties?.['vm.members']) || PROPERTY_DEFAULTS['vm.members']
			);
			const chains = {};
			for (const [note, effects] of Object.entries((typeof entry !== 'string' && entry.padChains) || {})) {
				chains[note] = effects.map((effectName) => padEffect(effectName));
			}
			padRacks[devicePath] = {
				pads: (census.pads ?? []).map(({ note, name: padName, class: padClass }) => ({ note, name: padName, class: padClass })),
				chains
			};
		}
	});
}

/** Every rack's chains by rack path (ADR-529), filled as scenes are built. */
export const RACK_CHAINS = {};

function registerRackChains(registry, rackPath, chains) {
	registry[rackPath] = chains.map((chain, index) => ({
		index,
		name: chain.name,
		color: chain.color ?? null,
		mute: chain.mute ? 1 : 0,
		solo: chain.solo ? 1 : 0,
		volume: chain.volume ?? 0.85,
		devices: (chain.devices ?? []).map((entry, d) => {
			const name = typeof entry === 'string' ? entry : entry.name;
			const className = (typeof entry !== 'string' && entry.className) || deviceClassName(entry.like ?? name);
			const params = (typeof entry === 'string' ? null : entry.params) ?? DEVICE_PARAMS[entry.like ?? name] ?? [];
			const path = `${rackPath}/chains/${index}/devices/${d}`;
			if (typeof entry !== 'string' && entry.chains) registerRackChains(registry, path, entry.chains);
			const isRack = ['AudioEffectGroupDevice', 'InstrumentGroupDevice', 'MidiEffectGroupDevice'].includes(className);
			return { index: d, name, className, params, type: className.includes('Midi') ? 4 : 2, rack: isRack ? 1 : 0 };
		})
	}));
}

/** A rack's `chain_devices` row value (ADR-529), or undefined. */
export function rackChainsValue(rackPath) {
	const chains = RACK_CHAINS[rackPath];
	if (!chains) return undefined;
	return JSON.stringify({
		chains: chains.map((c) => ({
			index: c.index,
			name: c.name,
			color: c.color,
			mute: c.mute,
			solo: c.solo,
			volume: c.volume,
			devices: c.devices.map((d) => ({ index: d.index, class: d.className, name: d.name, type: d.type, rack: d.rack }))
		}))
	});
}

/** A chain's mute, solo or volume set from the UI; false for no such chain. */
export function setRackChainField(rackPath, index, field, value) {
	const chain = RACK_CHAINS[rackPath]?.[index];
	if (!chain) return false;
	chain[field] = field === 'volume' ? Math.max(0, Math.min(1, Number(value))) : Number(value) ? 1 : 0;
	return true;
}

/** The `rack-chain` bundle's records: every chain's devices under the rack. */
export function rackChainRecords(rackPath) {
	const args = [];
	for (const c of RACK_CHAINS[rackPath] ?? []) {
		for (const d of c.devices) pushDeviceRecords(args, `${rackPath}/chains/${c.index}/devices/${d.index}`, d.name, d.className, d.params);
	}
	return args;
}

/**
 * One effect on a pad's chain. Its type follows its class — a class
 * naming Midi is a MIDI effect (4), anything else an audio effect (2);
 * that is a substring test rather than a prefix one because a Max MIDI
 * effect reports `MxDeviceMidiEffect` (no audio class here names Midi) — and
 * its position is decided by `padChainOrder`, never stored: MIDI effects
 * sit at the head of the chain before the instrument, audio effects after
 * it, the way the surface places them (2026-09-11).
 */
let padEffectSeq = 0;
function padEffect(name) {
	const className = deviceClassName(name);
	return { id: ++padEffectSeq, name, className, type: className.includes('Midi') ? 4 : 2, params: DEVICE_PARAMS[name] ?? [] };
}

/**
 * A pad's chain in Live's order — MIDI effects, the instrument, audio
 * effects — each entry carrying its chain index. The instrument is the
 * census's pad entry; `null` for a pad the kit has not populated.
 */
function padChainOrder(rack, note) {
	const pad = rack.pads.find((p) => p.note === note);
	if (!pad) return null;
	const effects = rack.chains[note] ?? [];
	const ordered = [
		...effects.filter((d) => d.type === 4),
		{ name: pad.name, className: pad.class, type: 1, instrument: true },
		...effects.filter((d) => d.type !== 4)
	];
	return ordered.map((d, index) => ({ ...d, index }));
}

/**
 * The rack's `vm.padFx` value (wire-protocol §2.6): every populated pad's
 * chain devices in chain order, as index, class, name and Live's
 * `Device.type` (1 instrument, 2 audio effect, 4 MIDI effect).
 */
export function vmPadFx(rack) {
	const pads = {};
	for (const pad of rack.pads) {
		pads[pad.note] = padChainOrder(rack, pad.note).map((d) => ({ index: d.index, class: d.className, name: d.name, type: d.type }));
	}
	return JSON.stringify({ pads });
}

/** The `vm.padChain.<note>` row's own value: that pad's presence entry, `null` for a pad the kit has not populated. */
export function padChainEntry(rack, note) {
	const pad = rack.pads.find((p) => p.note === note);
	if (!pad) return null;
	return JSON.stringify({ note, devices: JSON.parse(vmPadFx(rack)).pads[note] });
}

/**
 * A pad-scoped `state/full/tree`'s records (reason `pad-chain`): the D
 * and P records of the effects on the pad's chain, the instrument
 * skipped and its index kept, every path under `<rackPath>/pads/<note>`.
 * Empty for a pad with nothing but its instrument — a real answer.
 */
export function padChainRecords(rackPath, note, rack) {
	const args = [];
	for (const d of padChainOrder(rack, note) ?? []) {
		if (d.instrument) continue;
		pushDeviceRecords(args, `${rackPath}/pads/${note}/devices/${d.index}`, d.name, d.className, d.params);
	}
	return args;
}

/**
 * Append an effect to a track's own chain in a built scene — the browser
 * demo's track-level `device/load` (ADR-502). Its D and P records go after
 * the track's last device, with the parameters this file carries for that
 * name (none for a device it has no table for: the view draws ghosts, as a
 * shot of an unknown device does). Returns the new device's path.
 */
export function appendTrackDevice(scene, trackPath, name, className, like) {
	const args = scene.treeArgs;
	const prefix = `${trackPath}/devices/`;
	const topLevel = new RegExp(`^${prefix.replace(/[/]/g, '\\/')}(\\d+)$`);
	let insertAt = -1;
	let count = 0;
	for (let k = 0; k < args.length; k++) {
		const path = String(args[k + 1]);
		if (args[k] === 'D' && path.startsWith(prefix)) {
			if (topLevel.test(path)) count += 1;
			insertAt = k + 4;
		} else if (args[k] === 'P' && path.startsWith(prefix)) {
			insertAt = k + 8;
		}
	}
	if (insertAt < 0) throw new Error(`appendTrackDevice: no device records on ${trackPath}`);
	const devicePath = `${prefix}${count}`;
	const records = [];
	pushDeviceRecords(records, devicePath, name, className ?? deviceClassName(like ?? name), DEVICE_PARAMS[like ?? name] ?? []);
	args.splice(insertAt, 0, ...records);
	return devicePath;
}

/** Track colours a new track takes in turn (the demo's loads). */
const NEW_TRACK_COLORS = [COLOR.purple, COLOR.teal, COLOR.pink, COLOR.cyan, COLOR.yellow, COLOR.green];

/**
 * Add a track to a built scene, before the master — the browser demo's
 * `prepare_for_preset` (ADR-502). `instrument` is `{ name, like }` (a preset
 * named for itself, with the parameters of a device this file has a table
 * for), or null for an empty track (New Audio / New MIDI). No clips. Returns
 * the new track's path.
 */
export function appendTrack(scene, { name, kind = 'midi', role = '', preset = '', instrument = null }) {
	const args = scene.treeArgs;
	const master = args.findIndex((v, k) => v === 'T' && args[k + 1] === 'master');
	const count = args.filter((v, k) => v === 'T' && /^tracks\/\d+$/.test(String(args[k + 1]))).length;
	const trackPath = `tracks/${count}`;
	const records = [];
	pushTrack(records, trackPath, { name, kind, role, preset, color: NEW_TRACK_COLORS[count % NEW_TRACK_COLORS.length] });
	const devices = instrument ? [{ name: instrument.name, like: instrument.like }] : [];
	pushDevices(records, trackPath, devices, (scene.deviceProperties ??= {}), (scene.padRacks ??= {}));
	pushSlots(records, trackPath, {});
	args.splice(master < 0 ? args.length : master, 0, ...records);
	return trackPath;
}

/**
 * The last track, when it is empty (no devices, no clips) and of `kind` — the
 * one a load reuses rather than adding another, as the surface's prepare does
 * with the empty track the browser made on opening. Its records are removed,
 * so the `appendTrack` that follows takes its place and path. Returns the
 * path, or null.
 */
export function takeEmptyLastTrack(scene, kind) {
	const args = scene.treeArgs;
	const tracks = [];
	for (let k = 0; k < args.length; k++) {
		if (args[k] === 'T' && /^tracks\/\d+$/.test(String(args[k + 1]))) tracks.push(k);
	}
	const at = tracks.at(-1);
	if (at === undefined) return null;
	const trackPath = String(args[at + 1]);
	const isMidi = args[at + 7] === 1;
	if (isMidi !== (kind === 'midi')) return null;
	const owned = (k) => String(args[k + 1]).startsWith(`${trackPath}/`);
	for (let k = at + 1; k < args.length; k++) {
		if ((args[k] === 'D' || args[k] === 'C') && owned(k)) return null;
	}
	// T (16 values with its tag), then its S records (3 each), with nothing
	// else between.
	let end = at + 16;
	while (args[end] === 'S' && owned(end)) end += 3;
	args.splice(at, end - at);
	return trackPath;
}

/**
 * Put a different instrument at the head of a track's chain (a preset
 * loaded onto a pinned track): its D and P records replaced in place.
 */
export function replaceInstrument(scene, trackPath, { name, like }) {
	const devicePath = `${trackPath}/devices/0`;
	const className = deviceClassName(like ?? name);
	swapDevice(scene, devicePath, { name, className, params: DEVICE_PARAMS[like ?? name] ?? [] });
	if (className === 'DrumGroupDevice' && !scene.padRacks?.[devicePath]) {
		// A kit needs its pad table, as `pushDevices` builds one.
		const scratch = [];
		pushDevices(scratch, trackPath, [{ name, like }], (scene.deviceProperties ??= {}), (scene.padRacks ??= {}));
	}
	return devicePath;
}

/**
 * What a pad-targeted `device/load` does to the table: the preset joins
 * the pad's chain — an audio effect after the instrument, a MIDI effect
 * before it — named after its file the way Live names a freshly loaded
 * device (`Delay.adv` → Delay), with the class the table above says that
 * name reports. Returns the new entry with the chain index it landed at.
 */
export function appendPadDevice(rack, note, presetPath) {
	const file = String(presetPath).split('/').pop() ?? '';
	const name = file.replace(/\.(adv|adg|aupreset|amxd)$/i, '');
	const chain = (rack.chains[note] ??= []);
	const device = padEffect(name);
	chain.push(device);
	// `padChainOrder` copies its entries, so the match is by id — a second
	// Delay on the same pad must report its own index, not the first one's.
	const placed = padChainOrder(rack, note)?.find((d) => d.id === device.id);
	return { ...device, index: placed?.index ?? chain.length };
}

function pushSlots(args, trackPath, clips) {
	for (let slotIndex = 0; slotIndex < SLOTS_PER_TRACK; slotIndex++) {
		const slotPath = `${trackPath}/slots/${slotIndex}`;
		const clip = clips?.[slotIndex];
		args.push('S', slotPath, clip ? (clip.state ?? SLOT.hasClip) : SLOT.empty);
		if (clip) {
			args.push(
				'C',
				`${slotPath}/clip`,
				clip.name,
				clip.length ?? 4,
				clip.color ?? COLOR.grey,
				clip.pitch ?? 0
			);
		}
	}
}

/**
 * Device-property values the mock answers a `property/subscribe` with,
 * keyed by property name — the fallback behind a device's own
 * `properties` (see `pushDevices`). The Drum Rack view's seven virtual
 * macros (ADR-428): `t` in 0..1 for the pads and Start, the 0..8 FX-type
 * index, whole semitones for pitch — plus the `vm.members` census that
 * makes every control live (an unmapped DrumCell kit). Chosen so every
 * control reads off-centre in a shot — a pad dot away from the middle, a
 * selected FX type that isn't the first, a lifted Start, a transposed
 * kit.
 */
export const PROPERTY_DEFAULTS = Object.freeze({
	// Every rack's Show Devices toggle (ADR-529): folded until a step
	// unfolds it, which the mock echoes as Live's listener would.
	show_devices: 0,
	// And the chain Live shows its devices for: the first.
	selected_chain: 0,
	// How many macros a rack shows: Live's default, eight.
	visible_macro_count: 8,
	// And none of them a switch (ADR-590).
	macro_switches: '{}',
	// Every Hybrid Reverb: Live's IR lists, its first IR, a fresh device's
	// shaping (attack 0, decay at its 20 s top, size 100 %, shaping on).
	ir_category_list: JSON.stringify(HYBRID_IR_LISTS.categories),
	ir_file_list: JSON.stringify(HYBRID_IR_LISTS.files[0]),
	ir_category_index: 0,
	ir_file_index: 0,
	ir_attack_time: 0,
	ir_decay_time: 20,
	ir_size_factor: 1,
	ir_time_shaping_on: 1,
	// Every Wavetable: Osc 1 on Vintage / Brds Dual Saw with no effect, Osc 2
	// on Formant / AEIOU in FM, so a shot draws a table plain and one through
	// an effect.
	oscillator_wavetable_categories: JSON.stringify(WAVETABLE_NAMES.categories),
	oscillator_1_wavetable_category: WAVETABLE_NAMES.categories.indexOf('Vintage'),
	oscillator_1_wavetable_index: 0,
	oscillator_1_wavetables: JSON.stringify(WAVETABLE_NAMES.tables.Vintage),
	oscillator_1_effect_mode: 0,
	oscillator_2_wavetable_category: WAVETABLE_NAMES.categories.indexOf('Formant'),
	oscillator_2_wavetable_index: 0,
	oscillator_2_wavetables: JSON.stringify(WAVETABLE_NAMES.tables.Formant),
	oscillator_2_effect_mode: 1,
	// Live's selected pad, and one pad's own values off the kit values (the
	// Drums kit answers by name): a `--hold '.pad-tile[data-note="38"]'`
	// shot photographs the controls re-adjusting to pad 38.
	'vm.selectedPad': 36,
	'vm.pad.38.fx1': 0.9,
	'vm.pad.38.fx2': 0.15,
	'vm.pad.38.fxType': 7,
	'vm.pad.38.attack': 0.5,
	'vm.pad.38.decay': 0.25,
	'vm.pad.38.start': 0.6,
	'vm.pad.38.pitch': 12,
	'vm.pad.38.gain': 0.72,
	// The pad mixer column beside the held pads: 36 at 0 dB, 38 muted and down.
	'vm.pad.36.chainVolume': 0.85,
	'vm.pad.36.chainMute': 0,
	'vm.pad.38.chainVolume': 0.55,
	'vm.pad.38.chainMute': 1,
	'vm.fx1': 0.62,
	'vm.fx2': 0.3,
	'vm.fxType': 3,
	'vm.attack': 0.14,
	'vm.decay': 0.69,
	'vm.release': null,
	'vm.start': 0.22,
	'vm.pitch': -7,
	'vm.sustain': null,
	'vm.oscAmount': null,
	'vm.oscCoarse': null,
	'vm.pitchEnvAmount': null,
	'vm.pitchEnvAttack': null,
	'vm.spread': null,
	'vm.gain': 0.35,
	'vm.filterFreq': 0.68,
	'vm.filterRes': 0.22,
	'vm.members': DRUMCELL_KIT_MEMBERS
});

/**
 * Build the built-in synthetic scene.
 *
 * `trackCount` trims or repeats the roster so a shot can exercise the
 * one-track and the crowded-set layouts from the same fixture.
 */
export function buildDefaultScene({ trackCount = DEFAULT_TRACKS.length } = {}) {
	const roster = [];
	for (let i = 0; i < trackCount; i++) {
		const base = DEFAULT_TRACKS[i % DEFAULT_TRACKS.length];
		roster.push(i < DEFAULT_TRACKS.length ? base : { ...base, name: `${base.name} ${Math.floor(i / DEFAULT_TRACKS.length) + 1}` });
	}

	const treeArgs = [];
	// Two side-tables the mock surface needs beyond the tree itself:
	// which slot each track is PLAYING (the live channel the grid
	// demotes a snapshot state without) and how long each clip is (so a
	// notes reply can fill the clip's own window).
	const playing = [];
	const clipLengths = {};
	const audioClips = {};
	// Per-device `property/subscribe` answers, keyed by devicePath — what
	// lets two Drum Racks carry two different censuses.
	const deviceProperties = {};
	// Every Drum Rack's pads and their chains (issue #491), keyed by the
	// rack's devicePath — what the mock answers `vm.padFx` and a pad's
	// `vm.padChain.<note>` bundle from, and grows on a pad load.
	const padRacks = {};
	// Every track Permute's step position, frozen mid-bar: the telemetry
	// wire the view's playhead rides, which a shot never showed without it.
	// Mute on step 7 (an OFF step on Bass), pitch on step 3 (an ON one),
	// so one shot photographs the marker on both.
	const permuteSteps = [];
	// Every Tone Shaper's frame (`/toneshaper/frame`): the spectrum it hears
	// and the curve it applies, which its device sends thirty times a second
	// and which no view shows without — one still frame each, a pink-ish
	// slope with a body bump against a curve that leans the other way.
	const toneShaperFrames = [];
	roster.forEach((track, index) => {
		const trackPath = `tracks/${index}`;
		pushTrack(treeArgs, trackPath, track);
		pushDevices(treeArgs, trackPath, track.devices ?? [], deviceProperties, padRacks);
		(track.devices ?? []).forEach((entry, deviceIndex) => {
			const name = typeof entry === 'string' ? entry : entry.name;
			if (name === 'Permute') {
				permuteSteps.push({ devicePath: `${trackPath}/devices/${deviceIndex}`, mute: 6, pitch: 2, slice: 5, slicePlayed: 1 });
			}
			if (name === "Ben's Adaptive Tone Shaper") {
				const bands = Array.from({ length: 59 }, (_, b) => b);
				const bump = (b, at, width) => Math.exp(-(((b - at) / width) ** 2));
				toneShaperFrames.push({
					devicePath: `${trackPath}/devices/${deviceIndex}`,
					levels: bands.map((b) => -30 - b * 0.6 + 9 * bump(b, 14, 5) + 4 * bump(b, 36, 4)),
					gains: bands.map((b) => 1.5 - 4 * bump(b, 14, 6) + 3 * bump(b, 44, 7) - 2.5 * bump(b, 36, 4))
				});
			}
		});
		pushSlots(treeArgs, trackPath, track.clips);
		for (const [slotIdx, clip] of Object.entries(track.clips ?? {})) {
			clipLengths[`${trackPath}/slots/${slotIdx}/clip`] = clip.length ?? 8;
			// The VALUE is the file `clip/sample` answers with, not just a flag:
			// an empty path is provisional to every reader of that reply.
			if (track.kind === 'audio') audioClips[`${trackPath}/slots/${slotIdx}/clip`] = SCENE_CLIP_FILE;
			if (clip.state === SLOT.playing || clip.state === SLOT.recording) {
				playing.push({
					trackPath,
					slotIdx: Number(slotIdx),
					isAudio: track.kind === 'audio',
					lengthBeats: clip.length ?? 8,
					status: clip.state === SLOT.recording ? 2 : 1
				});
			}
		}
	});

	// Master emits as a T with trackPath "master" and (0, 0, -1) for the
	// group fields — §3.
	pushTrack(treeArgs, 'master', {
		name: 'Master',
		color: COLOR.grey,
		kind: 'audio',
		volume: 0.85
	});
	pushDevices(treeArgs, 'master', ['Mastering', 'Compressor']);

	return {
		name: 'default',
		version: PROTOCOL_VERSION,
		generation: 1,
		session: {
			// Legacy address, not v3 — tempo is the one exception in the
			// session family (v3Session.ts:97). Seeded under the v3 spelling
			// it was never routed, so every capture rendered the hardcoded
			// 120.0 BPM default instead of this value.
			'/looping/session/tempo': [122.0],
			'/looping/v3/session/is_playing': [1],
			// Song position, in beats. Static on purpose: a moving value
			// would make every capture land on a different frame.
			// 6.5 beats in 4/4 reads as bar 2, beat 3, sixteenth 3.
			'/looping/v3/session/song_time': [6.5],
			// TotalMix monitor levels (the R P C H M strip). Deliberately
			// spread across the scale so a capture shows the letter-ink
			// flip at both ends: `click` sits below its letter, `phones`
			// well above it, `main` right about ON it.
			//
			// In dB, the unit this wire has spoken since ADR-423. These were
			// 0..1 fractions, which every fader read as dB near 0 — five full
			// bars, the one reading a stranger's mixer-less set never shows.
			// Each is the old fraction's own level on the −65..+6 dB fader
			// (35 / 70 / 12 / 92 / 55 %), so the spread above still holds.
			'/looping/v3/totalmix/room': [-40.2],
			'/looping/v3/totalmix/playback': [-15.3],
			'/looping/v3/totalmix/click': [-56.5],
			'/looping/v3/totalmix/phones': [0.3],
			'/looping/v3/totalmix/main': [-26.0],
			// The live meters, one frame in channel order (room, playback,
			// click, phones, main). Room and Track sound above their fader
			// line, Phones below it, and Click and Main are silent: what the
			// rig's mixer sent on 2026-10-07, when silence sent nothing.
			'/looping/v3/totalmix_meters': [-28.0, -9.5, -300, -18.0, -300],
			'/looping/v3/session/metronome': [0],
			'/looping/v3/session/session_record': [0],
			'/looping/v3/session/loop': [0],
			'/looping/v3/session/loop_start': [0.0],
			'/looping/v3/session/loop_length': [16.0],
			'/looping/v3/session/signature_num': [4],
			'/looping/v3/session/signature_den': [4],
			'/looping/v3/session/scale_root': [2],
			'/looping/v3/session/scale_name': ['Minor'],
			'/looping/v3/session/scale_mode': [1],
			'/looping/v3/session/groove_amount': [0.0],
			'/looping/v3/session/clip_trigger_quantization': [4],
			'/looping/v3/session/auto_arm': [1],
			'/looping/v3/session/move_volume_knob': [0],
			// Deliberately mixed: auto_arm on, move_volume_knob off,
			// auto_capture on — so a shot of the System view exercises
			// both states of the Behavior band rather than one.
			'/looping/v3/session/auto_capture': [1],
			// The rig's foot switch, seeded from midiPedals and heard:
			// [enabled, channel, cc, mode, learn, heard].
			// The clip Live is showing. Nothing in the mock ever emitted this,
			// so `session.focusedClipPath` stayed null and the clip view's swap
			// pill — which mounts only for a focused AUDIO clip — could not be
			// photographed at all (ADR-440). Vox's "Verse" rather than the
			// Guitar's only clip, which is RECORDING: `clip/swap_file` refuses
			// one of those, so the pill would be photographing a refusal.
			'/looping/v3/clip/focused': ['tracks/4/slots/1/clip'],
			// Its groove, for the Groove view (opened by touching Q): on one of
			// the default tiles, at the approved design's Amount of 60.
			'/looping/v3/clip/groove/has_groove': ['tracks/4/slots/1/clip', 1],
			'/looping/v3/clip/groove/file': ['tracks/4/slots/1/clip', 'Swing MPC 3000 16ths 74'],
			'/looping/v3/clip/groove/property': ['tracks/4/slots/1/clip', 'timing_amount', 60.0]
		},
		// The AX helper's state as the BRIDGE publishes it (`/bridge/ax_helper`),
		// which is what gates the Drum Rack's kit/pad pill. Part of the scene so
		// a tour state can photograph the not-ready branch; it was hardcoded
		// `ready` in the mock, so that branch was unreachable.
		axHelper: { state: 'ready', detail: '' },
		// The bridge's feature switches as it publishes them
		// (`/bridge/features`, general-release audit §7b). The rig's by
		// default; a view or tour state can switch one off, or leave it on
		// with no answer, to photograph the general edition.
		features: structuredClone(DEFAULT_FEATURES),
		// The pedals as the bridge publishes them (`/bridge/pedals`, ADR-538):
		// the rig's USB foot switch and the piano pedal looping, the wah's
		// two pedals learned.
		pedals: {
			available: true,
			reason: '',
			wah: true,
			loop: {
				enabled: true,
				pedals: [
					{ channel: 10, cc: 23, mode: 'momentary', pressHigh: true },
					{ channel: 0, cc: 67, mode: 'momentary', pressHigh: true }
				],
				heard: true
			},
			wahToe: { pedal: { channel: 10, cc: 21 }, heard: true },
			wahSweep: { pedal: { channel: 10, cc: 20 }, heard: false }
		},
		treeArgs,
		playing,
		permuteSteps,
		toneShaperFrames,
		clipLengths,
		audioClips,
		deviceProperties,
		padRacks
	};
}

/**
 * The ETag token the mock puts on `state/full/tree`.
 *
 * A constant, deliberately. Until protocol 3.6.0 this file carried a
 * hand-mirrored FNV-1a because the UI *validated* the checksum on
 * `state/full/end` and a drifted copy showed up as a silently empty
 * UI. The UI no longer computes anything — it stores the token and
 * echoes it back as an ETag — so there is nothing here to keep in
 * step, and a mirror that can drift without consequence is worse than
 * no mirror.
 *
 * The mock never answers `state/full/unchanged`, so the value is never
 * compared to anything.
 */
export const SCENE_ETAG = '0x5cde0000';

/** Rename every `RACK_CHAINS` key under `from` to sit under `to` (a rack whose path moved). */
function rekeyRackChains(from, to) {
	if (from === to) return;
	const moved = Object.keys(RACK_CHAINS).filter((k) => k === from || k.startsWith(`${from}/`));
	const held = moved.map((k) => [k, RACK_CHAINS[k]]);
	for (const k of moved) delete RACK_CHAINS[k];
	for (const [k, v] of held) RACK_CHAINS[to + k.slice(from.length)] = v;
}

/**
 * `device/move_into` (ADR-551) on a built scene: the top-level device at
 * `devicePath` leaves its track (the rest renumbered, as Live does) and
 * joins the rack chain at `chainPath` at `index` (-1 appends). False when
 * either is not in the scene. Racks whose paths shift are re-keyed, so
 * their `chain_devices` rows still answer.
 */
export function moveTrackDeviceIntoChain(args, devicePath, chainPath, index) {
	const dm = /^(tracks\/\d+)\/devices\/(\d+)$/.exec(devicePath);
	const cm = /^(tracks\/\d+\/devices\/\d+(?:\/chains\/\d+\/devices\/\d+)*)\/chains\/(\d+)$/.exec(chainPath);
	if (!dm || !cm || !chainPath.startsWith(`${dm[1]}/devices/`)) return false;
	const trackPath = dm[1];
	const from = Number(dm[2]);
	const prefix = `${trackPath}/devices/`;
	const start = args.findIndex((v, k) => v === 'D' && String(args[k + 1]).startsWith(prefix));
	if (start < 0) return false;
	const groups = [];
	let k = start;
	for (;;) {
		const path = String(args[k + 1]);
		if (args[k] === 'D' && path.startsWith(prefix)) {
			groups.push(args.slice(k, k + 4));
			k += 4;
		} else if (args[k] === 'P' && path.startsWith(prefix)) {
			groups.at(-1).push(...args.slice(k, k + 8));
			k += 8;
		} else break;
	}
	const group = groups[from];
	if (!group) return false;
	const [, , name, className] = group;
	const params = [];
	for (let p = 4; p < group.length; p += 8) params.push(group.slice(p + 2, p + 8));
	// The rack's path once the device has left the track.
	let rackPath = cm[1];
	const rackTop = Number(/^tracks\/\d+\/devices\/(\d+)/.exec(rackPath)[1]);
	if (rackTop === from) return false;
	groups.splice(from, 1);
	for (let i = from; i < groups.length; i++) rekeyRackChains(`${prefix}${i + 1}`, `${prefix}${i}`);
	if (rackTop > from) rackPath = rackPath.replace(/^(tracks\/\d+\/devices\/)\d+/, `$1${rackTop - 1}`);
	const renumbered = groups.flatMap((g, i) =>
		g.map((v) => (typeof v === 'string' ? v.replace(/^(tracks\/\d+\/devices\/)\d+(?=\/|$)/, (m, p) => (p === prefix ? `${p}${i}` : m)) : v))
	);
	args.splice(start, k - start, ...renumbered);
	const chain = RACK_CHAINS[rackPath]?.[Number(cm[2])];
	if (!chain) return false;
	const at = index < 0 ? chain.devices.length : Math.max(0, Math.min(chain.devices.length, index));
	const base = `${rackPath}/chains/${chain.index}/devices/`;
	// Racks behind the insert move one place down the chain.
	for (let d = chain.devices.length - 1; d >= at; d--) rekeyRackChains(`${base}${d}`, `${base}${d + 1}`);
	chain.devices.splice(at, 0, { index: at, name, className, params, type: className.includes('Midi') ? 4 : 2, rack: 0 });
	chain.devices.forEach((d, i) => (d.index = i));
	return rackPath;
}
