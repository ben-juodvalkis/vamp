import { describe, expect, it } from 'vitest';
import { presetControl, DEVICE_CONTROLS } from '$lib/components/v6/device-panel/deviceControls';

/**
 * Each case is one preset loaded onto a track in the running Live (2026-10-25)
 * and removed: `saved` is what its file holds, `live` what Live reported for
 * the same parameters once it was loaded. Generated from those measurements.
 */
const CASES: Array<{ name: string; preset: string; className: string; params: Record<string, number>; labels: Record<string, string>; live: Record<number, number>; tol: Record<number, number> }> = [
	{ name: "Echo", preset: "A Bit Tipsy", className: "Echo", params: {"On": 1, "Delay_SyncL": 1, "Delay_TimeL": 0.3749999702, "Delay_SyncedDivisionL": -3.0, "Delay_SyncedSixteenthL": 3.0, "Delay_SyncModeL": 2.0, "Delay_OffsetL": 0.0, "Delay_TimeR": 0.3749999702, "Delay_SyncR": 1, "Delay_SyncedDivisionR": -3.0, "Delay_SyncedSixteenthR": 3.0, "Delay_SyncModeR": 2.0, "Delay_OffsetR": 0.0, "Delay_TimeLink": 0, "Delay_Repitch": 1, "Delay_RepitchSmoothingTime": 0.400000006, "Feedback": 0.6071428657, "FeedbackInvert": 0, "ChannelMode": 0.0, "InputGain": 0.0, "OutputGain": 1.0, "Clipper_Dry": 0, "Gate_On": 0, "Gate_Threshold": 0.0, "Gate_Release": 0.04999926314, "Ducking_On": 0, "Ducking_Threshold": 0.0, "Ducking_Release": 0.09999851137, "Filter_On": 1, "Filter_HighPassFrequency": 91.1631622, "Filter_HighPassResonance": 0.1659574509, "Filter_LowPassFrequency": 9367.44824, "Filter_LowPassResonance": 0.2425532043, "Modulation_Waveform": 5.0, "Modulation_Frequency": 1.99999928, "Modulation_Sync": 0, "Modulation_SyncedRate": 3.0, "Modulation_PhaseOffset": 180.0, "Modulation_EnvelopeMix": 0.7265625, "Modulation_AmountDelay": 0.03125, "Modulation_AmountFilter": 0.7578125, "Modulation_AmountDelayTimesFour": 0, "Reverb_Level": 0.6507936716, "Reverb_Decay": 0.7109375, "Reverb_Location": 1.0, "Noise_On": 1, "Noise_Amount": 0.1484375, "Noise_Type": 0.7890625, "Wobble_On": 1, "Wobble_Amount": 0.4296875, "Wobble_Type": 0.984375, "StereoWidth": 1.46031749, "DryWet": 0.4047619104}, labels: {}, live: {"1": 1, "2": 0.5653063654899597, "4": 3, "16": 0.4047619104385376, "52": 0.4047619104385376}, tol: {"2": 0.01} },
	{ name: "AutoPan", preset: "1to4 Note Contenders (Legacy)", className: "AutoPan", params: {"On": 1, "Type": 0.0, "Frequency": 1.00000024, "RateType": 1.0, "BeatRate": 9.0, "StereoMode": 0.0, "Spin": 0.0, "Phase": 180.0, "Offset": 0.0, "IsOn": 1, "Quantize": 0, "BeatQuantize": 2.0, "NoiseWidth": 0.5, "LfoAmount": 0.6377950907, "LfoInvert": 0, "LfoShape": 1.0}, labels: {}, live: {"1": 1, "2": 0.637795090675354, "3": 0.3996685743331909, "4": 9, "12": 0}, tol: {"3": 0.001} },
	{ name: "Hybrid", preset: "Car Garage", className: "Hybrid", params: {"On": 1, "PreDelay_Sync": 0, "PreDelay_Time": 0.01000000164, "PreDelay_Sixteenth": 2.0, "PreDelay_FeedbackTime": 0.0, "PreDelay_FeedbackSixteenth": 0.0, "Algorithm_Type": 0.0, "Algorithm_Delay": 0.0, "Algorithm_Freeze": 0, "Algorithm_FreezeIn": 0, "Algorithm_Decay": 0.5136002302, "Algorithm_Size": 0.380952388, "Algorithm_Damping": 1.0, "Algorithm_Diffusion": 1.0, "Algorithm_Modulation": 0.5, "Algorithm_Shape": 0.5, "Algorithm_BassMultiplier": 1.0, "Algorithm_BassCrossover": 440.0, "Algorithm_Shimmer": 0.5, "Algorithm_PitchShift": 12.0, "Algorithm_TidesAmount": 0.4920634925, "Algorithm_TidesRate": 12.0, "Algorithm_TidesWaveform": 0.578125, "Algorithm_TidesPhaseOffset": 90.0, "Algorithm_Quartz_LowDamping": 0.396825403, "Algorithm_Quartz_Distance": 0.206349209, "Algorithm_Prism_HighMultiplier": 1.0, "Algorithm_Prism_LowMultiplier": 0.1407092959, "Algorithm_Prism_CrossoverFrequency": 799.999939, "Algorithm_Prism_Sixth": 0.0, "Algorithm_Prism_Seventh": 0.0, "Eq_On": 1, "Eq_PreAlgo": 0, "Eq_LowBandType": 1.0, "Eq_LowBandFrequency": 81.6426239, "Eq_LowBandGain": 0.3927959204, "Eq_LowBandSlope": 1.0, "Eq_Peak1Frequency": 285.937958, "Eq_Peak1Gain": 0.9897836447, "Eq_Peak1Q": 0.7071067691, "Eq_Peak2Frequency": 1607.94775, "Eq_Peak2Gain": 1.65396178, "Eq_Peak2Q": 0.7071067691, "Eq_HighBandType": 1.0, "Eq_HighBandFrequency": 5000.0, "Eq_HighBandGain": 1.0, "Eq_HighBandSlope": 4.0, "Send": 1.0, "Routing": 1.0, "ConvoAlgoBlend": 0.2619047761, "Vintage": 2.0, "StereoWidth": 0.8412698507, "BassMono": 0, "DryWet": 1.0}, labels: {}, live: {"10": 0.1666666716337204, "53": 1}, tol: {"10": 0.01} },
	{ name: "ChannelEq", preset: "Boom Capture", className: "ChannelEq", params: {"On": 1, "HighpassOn": 0, "LowShelfGain": 4.15796185, "MidGain": 0.5138325095, "MidFrequency": 119.999985, "HighShelfGain": 0.535472393, "Gain": 1.05609536}, labels: {}, live: {"2": 0.9133858680725098, "3": 0.25984251499176025, "4": 0, "5": 0.3171408772468567}, tol: {"2": 0.003, "3": 0.003, "5": 0.003, "4": 0.001} },
	{ name: "Chorus2", preset: "Chorus Bass", className: "Chorus2", params: {"On": 1, "Mode": 0.0, "Shaping": 0.0, "Rate": 0.6585194468, "Amount": 0.6499999762, "Feedback": 0.0, "InvertFeedback": 0, "VibratoOffset": 0.0, "ChorusDelayTime": 1.0, "ChorusTapCount": 0.0, "HighpassEnabled": 1, "HighpassFrequency": 100.0, "Width": 1.0, "Warmth": 0.1047961935, "OutputGain": 1.25892854, "DryWet": 0.6000000238}, labels: {}, live: {"3": 0.3730158805847168, "15": 0.6000000238418579}, tol: {"3": 0.01} },
	{ name: "DrumBuss", preset: "Bonzo on the Dials", className: "DrumBuss", params: {"On": 1, "EnableCompression": 1, "DriveAmount": 0.3888888955, "DriveType": 1.0, "CrunchAmount": 0.5, "DampingFrequency": 20000.0, "TransientShaping": 0.0, "BoomFrequency": 48.9994278, "BoomAmount": 0.0, "BoomDecay": 1.0, "BoomAudition": 0, "InputTrim": 1.0, "OutputGain": 0.5529673696, "DryWet": 1.0}, labels: {}, live: {"6": 0, "13": 1}, tol: {} },
	{ name: "Saturator", preset: "808 Shaper", className: "Saturator", params: {"On": 1, "PreDrive": 0.0, "PreDcFilter": 0, "Type": 2.0, "ColorOn": 1, "BaseDrive": 5.39999962, "ColorFrequency": 1000.0, "ColorWidth": 0.3000000119, "ColorDepth": 0.0, "PostClip": 0.0, "PostDrive": 0.0, "DryWet": 1.0, "BassShaperThreshold": -50.0, "WsDrive": 1.0, "WsLin": 0.5, "WsCurve": 0.05000000075, "WsDamp": 0.0, "WsPeriod": 0.0, "WsDepth": 0.0}, labels: {}, live: {"1": 0.5, "10": 1, "11": 1}, tol: {} },
	{ name: "GlueCompressor", preset: "Bass - Low Extender", className: "GlueCompressor", params: {"On": 1, "Threshold": -21.9047623, "Range": 25.0, "Makeup": 5.0, "Attack": 5.0, "Ratio": 1.0, "Release": 0.0, "DryWet": 1.0, "PeakClipIn": 1, "OnOff": 0, "Volume": 1.0, "Mode": 5.0, "Freq": 200.0, "Q": 0.7071067691, "Gain": 0.0}, labels: {}, live: {"1": -21.904762268066406, "3": 5}, tol: {} },
	{ name: "StereoGain", preset: "Bass Mono", className: "StereoGain", params: {"On": 1, "PhaseInvertL": 0, "PhaseInvertR": 0, "ChannelMode": 1.0, "StereoWidth": 1.0, "MidSideBalance": 1.0, "Mono": 0, "BassMono": 1, "BassMonoFrequency": 120.0, "Balance": 0.0, "Gain": 1.0, "LegacyGain": 0.0, "Mute": 0, "DcFilter": 0}, labels: {}, live: {"9": 0}, tol: {"9": 0.01} },
	{ name: "BeatRepeat", preset: "Airpusher", className: "BeatRepeat", params: {"On": 1, "Chance": 0.700787425, "Interval": 2.0, "Offset": 0.0, "Grid": 7.0, "BlockTripplets": 1, "GridChance": 3.0, "GridChanceType": 2.0, "Gate": 8.0, "DampVolume": 0.0, "DampPitch": 0.6377952695, "BasePitch": 12.0, "MixType": 1.0, "WetLevel": 1.0, "FilterOn": 1, "MidFreq": 3864.98828, "BandWidth": 4.484375, "InstantRepeat": 0}, labels: {}, live: {"1": 0.7007874250411987}, tol: {} },
	{ name: "MidiRandom", preset: "Blue", className: "MidiRandom", params: {"On": 1, "Chance": 0.1031746045, "Choices": 1.0, "Scale": 1.0, "Sign": 0.0, "Alternate": 0, "UseCurrentScale": 0}, labels: {}, live: {"1": 0.1031746044754982}, tol: {} },
	{ name: "Pedal", preset: "Pedal", className: "Pedal", params: {"On": 1, "Type": 0, "Gain": 0, "Output": 0, "Bass": 0, "Mid": 0, "Treble": 0, "MidFreq": 1, "Sub": 0, "DryWet": 1}, labels: {}, live: {"2": 0}, tol: {} },
	{ name: "Gate", preset: "Gate", className: "Gate", params: {"On": 1, "Threshold": 0.0003162277571, "Attack": 3.5, "Hold": 10, "Release": 15, "Return": 3, "Gain": -40}, labels: {}, live: {"1": 0, "4": 0.4860469698905945}, tol: {"4": 0.001} },
	{ name: "PhaserNew", preset: "Phaser-Flanger", className: "PhaserNew", params: {"On":1,"Modulation_Amount":0.9761904478,"Modulation_Waveform":1,"Modulation_Frequency":0.1486274302,"Modulation_Frequency2":0.5,"Modulation_Sync":0,"Modulation_Sync2":0,"Modulation_SyncedRate":4,"Modulation_SyncedRate2":4,"Modulation_PhaseOffset":0,"Modulation_SpinEnabled":0,"Modulation_Spin":0,"Modulation_DutyCycle":0.1000000238,"Modulation_LfoBlend":0,"Modulation_EnvelopeEnabled":1,"Modulation_EnvelopeAmount":0,"Modulation_EnvelopeAttack":0.001000000047,"Modulation_EnvelopeRelease":0.1199999899,"Mode":0,"Notches":2,"FlangerDelayTime":0.002500000177,"DoublerDelayTime":0.07999999821,"ModulationBlend":0,"CenterFrequency":399.999969,"Spread":0.3515625,"Feedback":0,"Warmth":0,"SafeBassFrequency":79.9999924,"InvertWet":0,"OutputGain":0.9999999404,"DryWet":1}, labels: {}, live: {"3":0.3253968358039856,"25":0}, tol: {} },
	{ name: "Redux2", preset: "Redux", className: "Redux2", params: {"On":1,"SampleRate":40000,"Jitter":0,"BitDepth":16,"QuantizerShape":0,"QuantizerDcShift":0,"EnablePreFilter":0,"EnablePostFilter":1,"PostFilterValue":0,"DryWet":1}, labels: {}, live: {"1":1,"8":0.5}, tol: {} },
	{ name: "Compressor2", preset: "Compressor", className: "Compressor2", params: {"On":1,"Threshold":1.99526238,"Ratio":4,"ExpansionRatio":1.14999998,"Attack":2,"Release":50,"AutoReleaseControlOnOff":0,"Gain":0,"GainCompensation":0,"DryWet":1,"Model":1,"LegacyModel":1,"LogEnvelope":1,"LegacyEnvFollowerMode":0,"Knee":6,"LookAhead":0,"SideListen":0,"OnOff":0,"Volume":1,"SideChainEq_On":0,"SideChainEq_Mode":3,"SideChainEq_Freq":97.9965515}, labels: {}, live: {"1":1}, tol: {} },
	{ name: "Shifter", preset: "Shifter", className: "Shifter", params: {"On":1,"Lfo_Amount":0,"Lfo_AmountPitch":0,"Lfo_Waveform":1,"Lfo_SyncOn":0,"Lfo_RateHz":0.4999999404,"Lfo_SyncedRate":12,"Lfo_SpinOn":1,"Lfo_PhaseOffset":180,"Lfo_SpinAmount":0,"Lfo_Offset":0,"Lfo_SHWidth":0,"Lfo_DutyCycle":0,"Pitch_Coarse":0,"Pitch_Fine":0,"Pitch_WindowSize":0.07999999076,"ModBasedShifting_Fine":-1,"ModBasedShifting_FShift_Coarse":0,"ModBasedShifting_RingMod_Coarse":1,"ModBasedShifting_RingMod_Drive":0,"ModBasedShifting_RingMod_DriveAmount":0,"MidiPitch_Glide":0,"EnvelopeFollower_On":0,"EnvelopeFollower_Attack":0.006000000052,"EnvelopeFollower_Release":0.200000003,"EnvelopeFollower_AmountHz":0,"EnvelopeFollower_AmountPitch":0,"Delay_On":0,"Delay_SyncOn":1,"Delay_TimeSeconds":0.2499999702,"Delay_SyncedTime":9,"Delay_Feedback":0,"Global_ShifterMode":2,"Global_Tone":22000,"Global_Wide":0,"Global_DryWet":1}, labels: {}, live: {"18":0,"32":2}, tol: {} },
	// 2026-11-06: the rig's User Library defaults and presets, loaded, read and removed (preset_measure.js).
	{ name: "AutoPan2", preset: "Auto Pan-Tremolo", className: "AutoPan2", params: {"On": 1, "Mode": 1, "Modulation_Amount": 0, "Modulation_Waveform": 0, "Modulation_Invert": 0, "Modulation_TimeMode": 5, "Modulation_Frequency": 1, "Modulation_Time": 1.00000012, "Modulation_SyncedRate": 6, "Modulation_Sixteenth": 2, "Modulation_Phase": 180}, labels: {}, live: {"1": 1, "2": 0, "3": 0, "4": 0, "5": 5, "6": 0.35995158553123474, "8": 6, "9": 2}, tol: {"6": 1e-6} },
	{ name: "Eq8", preset: "EQ Eight", className: "Eq8", params: {"On": 1, "GlobalGain": 0, "Scale": 1, "IsOn": 1, "Mode": 1, "Freq": 30, "Gain": 0, "Q": 0.7071067691, "IsOn#5": 1, "Mode#5": 3, "Freq#5": 1000, "Gain#5": 0, "Q#5": 0.7071067691}, labels: {}, live: {"24": 1, "26": 0.5983683466911316, "27": 0}, tol: {"26": 1e-5} },
	{ name: "Eq8", preset: "Bancroft Studio Resonances", className: "Eq8", params: {"On": 1, "GlobalGain": 0, "Scale": 1, "IsOn": 1, "Mode": 4, "Freq": 182.450714, "Gain": 0, "Q": 18, "IsOn#5": 1, "Mode#5": 4, "Freq#5": 2548.20776, "Gain#5": -0.07177033275, "Q#5": 18}, labels: {}, live: {"24": 1, "26": 0.7199074029922485, "27": -0.0717703327536583}, tol: {"26": 1e-5, "27": 1e-9} },
	{ name: "Delay", preset: "PingPong v 8", className: "Delay", params: {"On": 1, "DelayLine_Link": 1, "DelayLine_PingPong": 1, "DelayLine_SyncL": 1, "DelayLine_TimeL": 0.3749999404, "DelayLine_SyncedSixteenthL": 2, "Feedback": 0.6000000238, "DryWet": 0.5600000024}, labels: {}, live: {"4": 1, "6": 0.5953847169876099, "8": 2, "12": 0.6315789818763733}, tol: {"6": 2e-4, "12": 1e-6} },
	{ name: "Delay", preset: "Simple Delay v8", className: "Delay", params: {"On": 1, "DelayLine_Link": 0, "DelayLine_SyncL": 1, "DelayLine_TimeL": 0.3749999404, "DelayLine_SyncedSixteenthL": 3, "Feedback": 0, "DryWet": 0.5}, labels: {}, live: {"4": 1, "6": 0.5953847169876099, "8": 3, "12": 0}, tol: {"6": 2e-4} },
	// Max devices (2026-10-26): what the server reads from each .amxd (parseAmxd), and what Live reported once it loaded.
	{ name: "Octave", preset: "Octave", className: "MxDeviceAudioEffect", params: {"Semitones": -12, "Mix": 100, "Tone": 100, "Response": 0, "Quality": 0}, labels: {}, live: {"2": 100}, tol: {} },
	{ name: "Comb", preset: "Comb", className: "MxDeviceAudioEffect", params: {"Feedback": 17.58, "Tune": 0, "Mix": 17.58}, labels: {}, live: {"1": 0, "2": 17.579999923706055, "3": 17.579999923706055}, tol: {"2": 1e-4, "3": 1e-4} },
	{ name: "Blur", preset: "Blur", className: "MxDeviceAudioEffect", params: {"Drive": 100, "Rate": 22, "Seam": 36, "Mix": 0, "Width": 0, "Clip": 1, "Restart": 1}, labels: {}, live: {"4": 0}, tol: {} },
	{ name: "NoteChance", preset: "Note Chance", className: "MxDeviceMidiEffect", params: {"Chance": 100}, labels: {}, live: {"1": 100}, tol: {} },
	{ name: "GlitchLoop", preset: "GlitchLoop", className: "MxDeviceAudioEffect", params: {"Clock": 5, "Dry/Wet": 35.7033}, labels: {}, live: {"19": 35.70330047607422}, tol: {"19": 1e-4} },
	{ name: "MultibandDynamics", preset: "Multiband Dynamics", className: "MultibandDynamics", params: {"On": 1, "OutputGain": 0, "BelowThresholdMid": -27.125, "BelowRatioMid": 0}, labels: {}, live: {"27": 0}, tol: {} },
	{ name: "MidiVelocity", preset: "Velocity", className: "MidiVelocity", params: {"On": 1, "Drive": 0, "Compand": 0, "Random": 0, "Mode": 0, "Operation": 2, "MaxOut": 127, "MinOut": 1, "Range": 127, "Lowest": 1}, labels: {}, live: {"3": 0}, tol: {} },
	{ name: "MidiArpeggiator", preset: "Arpeggiator", className: "MidiArpeggiator", params: {"On": 0, "Mode": 14, "SyncState": 1, "SyncedRate": 6, "FreeRate": 20, "Gate": 1}, labels: {}, live: {"0": 0, "5": 6, "8": 1}, tol: {} },
	{ name: "MidiChord", preset: "Chord", className: "MidiChord", params: {"On": 1, "Shift1": 0, "ShiftScaleDegrees1": 0, "Velocity1": 1, "Chance1": 1}, labels: {}, live: {"3": 1}, tol: {} },
	{ name: "GuitarRack", preset: "Guitar", className: "AudioEffectGroupDevice", params: {"MacroControls.0": 0.0, "MacroControls.1": 20.0, "MacroControls.2": 87.2762375}, labels: {"MacroDisplayNames.0": "Gain"}, live: {"1": 0}, tol: {} },
];

describe('preset faces start where Live puts the loaded preset', () => {
	for (const c of CASES) {
		it(`${c.name}: ${c.preset}`, () => {
			const got = presetControl({ className: c.className, params: c.params, labels: c.labels }, c.preset);
			expect(got).not.toBeNull();
			for (const [index, live] of Object.entries(c.live)) {
				const tol = c.tol[Number(index)] ?? 1e-6;
				expect(Math.abs((got!.values[Number(index)] ?? NaN) - live), `parameter ${index}`).toBeLessThanOrEqual(tol);
			}
		});
	}

	it('a rack the app knows is its tile; any other is its first macro, by the rack\'s name for it', () => {
		const rack = CASES.find((c) => c.className === 'AudioEffectGroupDevice')!;
		const known = presetControl({ className: rack.className, params: rack.params, labels: rack.labels }, 'Guitar');
		expect(known?.control.kind === 'slider' && known.control.title).toBe('Gtr/Bass');
		const other = presetControl({ className: rack.className, params: rack.params, labels: rack.labels }, 'Dub Space');
		expect(other?.control.kind === 'slider' && other.control.title).toBe('Gain');
	});

	it('a Max device is found by its name: its class is shared', () => {
		expect(presetControl({ className: 'MxDeviceAudioEffect', params: { Mix: 50 } }, 'Blur')?.control.title).toBe('Blur');
		expect(presetControl({ className: 'MxDeviceAudioEffect', params: { Mix: 50 } }, 'Octave')?.control.title).toBe('Pitch');
		expect(presetControl({ className: 'MxDeviceAudioEffect', params: {} }, 'Comb')).toBeNull();
	});

	it("the Shifter's one Amount follows its mode", () => {
		const shifter = DEVICE_CONTROLS.shifter!.control;
		if (shifter.kind !== 'slider') throw new Error('slider');
		const at = (values: Record<number, number>) => (ref: number | { index: number }) => values[typeof ref === 'number' ? ref : ref.index];
		const pitch = at({ 32: 0, 13: 12 });
		expect(shifter.read(pitch)).toBeCloseTo(0.75);
		expect(shifter.write(0.25, pitch)).toEqual([[13, -12]]);
		const freq = at({ 32: 1, 17: 0.6 });
		expect(shifter.read(freq)).toBeCloseTo(0.6);
		expect(shifter.write(0.4, freq)).toEqual([[17, 0.4]]);
		const ring = at({ 32: 2, 18: 0.375 });
		expect(shifter.read(ring)).toBeCloseTo(0.5);
		expect(shifter.write(1, ring)).toEqual([[18, 0.75]]);
		// A ghost loads into Ring.
		expect(shifter.write(1, at({}))).toEqual([[32, 2], [18, 0.75]]);
	});

	it("the Auto Filter's pad follows its filter type", () => {
		const filter = DEVICE_CONTROLS.filter!.control;
		if (filter.kind !== 'xy') throw new Error('xy');
		const at = (values: Record<number, number>) => (ref: number | { index: number }) => values[typeof ref === 'number' ? ref : ref.index];
		const lowPass = at({ 4: 0, 1: 0.3, 2: 0.4 });
		expect(filter.read(lowPass)).toEqual({ x: 0.3, y: 0.4 });
		expect(filter.write(0.6, 0.7, lowPass)).toEqual([[1, 0.6], [2, 0.7]]);
		const dj = at({ 4: 5, 1: 0.3, 2: 0.4, 9: 0.8 });
		expect(filter.read(dj)).toEqual({ x: 0.8, y: 0.4 });
		expect(filter.write(0.25, 0.7, dj)).toEqual([[9, 0.25], [2, 0.7]]);
		expect(filter.curve!(dj)).toBe('highpass');
		const vowel = at({ 4: 9, 1: 0.3, 2: 0.4, 10: 12, 11: 0.6 });
		expect(filter.read(vowel).x).toBeCloseTo(48 / 72, 9);
		expect(filter.read(vowel).y).toBe(0.6);
		expect(filter.write(0.25, 0.9, vowel)).toEqual([[10, -18], [11, 0.9]]);
		// A ghost is a Low-pass, open.
		expect(filter.read(at({}))).toEqual({ x: 1, y: 0 });
		expect(filter.write(0.5, 0.5, at({}))).toEqual([[1, 0.5], [2, 0.5]]);
	});

	it("a DJ or Vowel preset's tile draws its own pair", () => {
		// What Live 13's Vocal Quivver and DJ Filter Soft Clip save (Core
		// Library, read 2026-11-29); not loaded, so the DJ Control's -1..1 is
		// the default preset's reading (djControlValue).
		const vowel = presetControl(
			{ className: 'AutoFilter2', params: { Filter_Frequency: 9999.998, Filter_Resonance: 0.7222, Filter_Type: 9, Filter_DjControl: 0, Filter_VowelPitch: 12, Filter_VowelFormant: 0 } },
			'Vocal Quivver'
		)!;
		const get = (values: Record<number, number>) => (ref: number | { index: number }) => values[typeof ref === 'number' ? ref : ref.index];
		if (vowel.control.kind !== 'xy') throw new Error('xy');
		expect(vowel.control.read(get(vowel.values)).x).toBeCloseTo(48 / 72, 9);
		expect(vowel.control.read(get(vowel.values)).y).toBe(0);
		const dj = presetControl(
			{ className: 'AutoFilter2', params: { Filter_Frequency: 9999.998, Filter_Resonance: 0.45, Filter_Type: 5, Filter_DjControl: 0 } },
			'DJ Filter Soft Clip'
		)!;
		if (dj.control.kind !== 'xy') throw new Error('xy');
		expect(dj.control.read(get(dj.values))).toEqual({ x: 0.5, y: 0.45 });
		// A file from before DJ and Vowel saved theirs still opens at its frequency.
		const old = presetControl({ className: 'AutoFilter2', params: { Filter_Frequency: 169.668594, Filter_Resonance: 0.4453125, Filter_Type: 2 } }, 'Disco Filter')!;
		expect(old.values[9]).toBe(0.5);
		expect(old.values[10]).toBe(0);
	});

	it('draws nothing for a class with no control, or a file missing the values', () => {
		expect(presetControl({ className: 'Roar', params: {} }, 'Roar')).toBeNull();
		expect(presetControl({ className: 'Echo', params: {} }, 'Echo')).toBeNull();
	});
});
