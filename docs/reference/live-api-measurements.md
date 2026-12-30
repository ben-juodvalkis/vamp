# Live's API, measured

What the Live Object Model does that its documentation doesn't say, measured on the rig. For
the API itself, read Cycling '74's [LOM reference](https://docs.cycling74.com/apiref/lom/)
(the Max `LiveAPI` projection of the same object graph), or ask the running Live: the surface's
probes (`/looping/probe/lom_introspect`, `py_introspect`; `owner/probes/lom_probe_driver.js`,
`surface/CLAUDE.md` "LOM probes") read any attribute or method off the live objects. When a doc
and the running Live disagree, Live wins.

Until 2026-09-28 these notes lived inside a scrape of Cycling '74's pages
(`documentation/lom-reference.md`, in Looping's history), which is not ours to publish.

**Reading the Max docs for Python.** Same objects, Pythonic accessors:

- `get foo` → `obj.foo`
- `set foo value` → `obj.foo = value`
- `observe foo` → `obj.add_foo_listener(cb)` / `remove_foo_listener(cb)`
- `call method args…` → `obj.method(args…)`

The UI reaches the LOM only through the surface, over the v3 wire ([wire-protocol.md](wire-protocol.md)).

## Object identity

- **Every read hands back a fresh Python wrapper** (Live 13.0b26, 2026-11-25, issue #14). Two
  reads of `song.tracks[0]`, of `tracks[1].devices[0]` / `devices[1]`, of `song.scenes[0]`, and
  `view.selected_track` against `tracks[1]`, each held at once: Python's own `object.__eq__` (an
  identity test, reached through `Track.__mro__[4]` with both wrappers passed as `lom_invoke`
  `$ref` arguments) answered `NotImplemented` for every pair, and `True` for one wrapper passed
  twice. So `is` and `id()` never match across two reads; key by `_common.safe_int_id`
  (`_live_ptr`) and compare with `path_resolver.same_lom_handle`. Comparing the `at 0x…` in
  reprs proves nothing: a wrapper is freed after each read and the next lands at the same
  address (tracks 0 and 1 printed the same two addresses in turn).
- **Live's own `==` compares the LOM object**: `LomObject.__eq__` is overridden, `True` for two
  wrappers of one track or device or scene, `False` (not `NotImplemented`) for different tracks.

## Song

- **`undo()`** returns the entry's label (`'Undo Custom Action'`), so a probe can read what it
  actually undid before deciding whether to redo.
- **`begin_undo_step` / `end_undo_step` are not reference-counted.** Measured 2026-09-16 on Live
  12.4.15b2: `begin` → `begin` → write A → `end` → write B → `end`, then undo twice. Undo #1
  restored only B; undo #2 restored A: two separate steps, both named `Custom Action`. The inner
  `end_undo_step` closed the step the outer `begin` opened, and everything written after it
  landed in a fresh one. **Live 13.0b26 is the same** (2026-11-25, the same sequence on a pad's
  Pan and Detune: undo #1 restored Detune alone, undo #2 Pan, both `Undo Custom Action`).
  So a long-held step was not safe against anything else that opens and closes its own. Measured
  through the surface (2026-11-25, issue #14): `show_for_swap` opened the swap's step, a pad's
  Pan moved, `vm.pad.36.decay` went through `property/set` (DrumVM's own step), Detune moved,
  then `finish_swap`. In three runs of four, undo #1 reverted the decay **and** the Detune, and
  undo #2 the Pan: the gesture split the swap in two. Since then every component opens and
  closes the step through `component_util.begin_undo_step` / `end_undo_step`, which count per
  song: a begin while a step is open joins it and only the outermost end calls Live.
- **Live does not coalesce one handler's writes to different parameters into one undo step**
  (2026-09-07, 12.4.15b1): wrap a fan-out in `begin_undo_step()` / `end_undo_step()`.

## Track

- **`fold_state`** raises on a non-foldable track: gate on `is_foldable` (true for a Group Track)
  first; `getattr(…, default)` does not swallow it. There is no `add_fold_state_listener` (Live
  12.4.5b8); observe `Song.visible_tracks` instead (ADR-410).
- **`is_visible`** has no `add_is_visible_listener` (12.4.5b8); the UI derives visibility from the
  group tree (ADR-410).
- **`insert_device(device_name, target_index?)`** (Live 12.3+), measured 2026-09-10 on 12.4.15b2:
  takes the display name (`class_display_name`: `Delay`, `Auto Filter`, `Hybrid Reverb`,
  `Phaser-Flanger`, `Chorus-Ensemble`, `Beat Repeat`, `Utility`…), returns the device, applies the
  User Library default for that device (`Defaults/Audio Effects/<name>.adv`, whose stored
  `UserName` becomes the device's name), one undo step. A MIDI effect must be given an index
  before any instrument or audio effect, or it raises. Racks, plug-ins and Max devices raise.

## Track.View

- **`device_insert_mode`** (0 end, 1 left, 2 right of the selection), measured 2026-09-14 on
  12.4.15b2 (ADR-437): it reads as a bool, `True` in the default mode and `False` after 1 or 2 is
  written. The setter takes an int, a string raises, and writing `1`/`True` does not restore the
  default: only `0` does. It decides where `browser.load_item` puts a preset: default, on the track
  after the top-level device holding the selection (a rack); 1 or 2, beside the selected device
  inside its chain. The surface's pad loads write 2 for the call and 0 after.

## Clip

- **`get_all_notes_extended` takes no arguments** (Live 13.0b26, 2026-11-25): the bare call
  returns a `MidiNoteVector`; `(0, 128, 0.0, 4.0)` raises `ArgumentError` ("did not match C++
  signature: get_all_notes_extended(TPyHandle<AClip>)"). The ranged form is
  `get_notes_extended(from_pitch, pitch_span, from_time, time_span)`, which answered both
  `(0, 128, 0.0, 4.0)` and `(36, 1, 0.0, 4.0)`. The surface reads through
  `_common.read_all_notes`. `set_notes` wants a tuple: a list raises `ArgumentError`.
- **`is_playing`** can read True while `Song.is_playing` is False (12.4.15b2, ADR-440).
- **`warp_markers`**: in Python a `WarpMarkerVector` of `.beat_time` / `.sample_time` (seconds). A
  fresh warped clip has three: start, end, and a hidden one 1/32 beat past the end.
- **`add_warp_marker`**: `Live.Clip.WarpMarker(sample_time, beat_time)`, sample time first, in
  seconds; a dict raises `TypeError`. A marker that would cross a neighbor raises `RuntimeError`.
- **`move_warp_marker(beat_time, distance)`** moves it by `distance` beats and leaves its audio
  point put. A move past a neighbor is clamped just short of it, with no error. Moving the end
  marker carries the hidden marker 1/32 beat after it.
  **It leaves no undo step** (12.4.15b5, 2026-09-30): moved 7 → 8 from Python, then `song.undo()`
  reverted the step before it and left the marker at 8. `add_warp_markers_listener` exists and fires
  on it, so an observer sees the move.
- **`remove_warp_marker(beat_time)`** needs exactly `beat_time` (4.1 misses a marker at 4.09:
  `RuntimeError`). The first marker can be removed, which Live's UI refuses.
- **`automation_envelope(param)`**: the clip's [Envelope](#envelope) for a parameter, or `None` if
  it has none (always `None` on an Arrangement clip or another track's parameter).
- **`create_automation_envelope(param)`**: an empty Envelope (no events; reads the parameter's
  current value everywhere). Session clips only.
- **`clear_envelope(param)`** takes the DeviceParameter; `automation_envelope` then answers `None`.
- **`beat_to_sample_time` / `sample_to_beat_time`** work in samples, not the seconds a WarpMarker
  uses: divide by `sample_rate`.

## Groove pool and groove files

Measured on Live 12.4.15b2–b4, 2026-09-29 (issue #1, the groove chooser).

- **The API cannot create, copy, delete or re-pattern a groove.** `GroovePool` is `grooves` and
  its listener; a `Groove` is `name`, `base` and the four amounts. `clip.groove = None` raises
  `ArgumentError`: a groove can be replaced on a clip, never removed.
- **`browser.load_item(<.agr>)` appends a new pool entry every call**, synchronously, named after
  the file (`Swing 16ths 57`), attached to no clip. It carries the file's own amounts (the Core
  Library's Swing files: Timing 100, the rest 0) and its grid as `base`.
- **The Core Library is a Pack to the browser** (`browser.packs` → `Core Library` → `Grooves` →
  `Swing/{Basic,Logic,MPC,Notator,SP 1200}`, `Style`, `Percussion`, `Utility`), though
  `Library.cfg` lists no slice for it. Names keep `.agr`. All 219 files are loadable, the binary
  ones included. Walking the whole Core Library (7,517 items) took 66 ms; a load, 14 ms.
- **A pool entry takes any name**, `·` and `#` included, and reads it back as written.
- **`.agr` on disk:** gzipped or plain XML with `<Grid Value=…>` (0 1/4, 1 1/8, 2 1/8T, 3 1/16,
  4 1/16T, 5 1/32), `<MidiNoteEvent Time=… Velocity=…>` and the four amounts — except 103 of the
  219, in Ableton's binary format (magic `ab1e5678`): all of Logic and Notator, 9 MPC,
  10 Percussion, 9 Style, 1 Utility. File names are unique across the 219.

## Envelope

`Live.Envelope.Envelope`, from `Clip.automation_envelope(param)` / `create_automation_envelope(param)`.
Not in Cycling '74's pages. Measured on Live 12.4.15b4 (2026-09-27) with a throwaway probe, since
removed; the classes are also in 12.4.2 Suite.

| Function | Signature | Behavior |
|----------|-----------|----------|
| create_event | `(EnvelopeEvent(time, value[, EnvelopeEventControlCoefficients(x1, y1, x2, y2)]))` | Add a breakpoint. Two breakpoints make a **linear ramp**. An event at a time that already has one is **added, not replaced**: two events at one time make a vertical jump. Times outside the clip are kept |
| events_in_range | `(from, to)` → `EnvelopeEventVector` | Events with `.time`, `.value`, `.control_coefficients` |
| delete_events_in_range | `(from, to)` | Inclusive at both ends |
| insert_step | `(time, length, value)` | Flat block over `[time, time+length]` as four events; the envelope is continuous outside it |
| value_at_time | `(time)` → float | Interpolated, in the parameter's own units; before the first event it holds the first event's value |

- **Curves: write breakpoints right to left.** A segment's curve lives on its start event, and
  Live discards the coefficients of an event that has no later event yet: written first, the start
  point comes back `0.5, 0.5, 0.5, 0.5` and the ramp is straight. Written after its end point it
  keeps them, arbitrary values included, and `value_at_time` follows the curve. Inserting a point
  into a curved segment keeps the start event's coefficients, which then shape the shorter
  segment. Rewriting an identical event (same time and value) is ignored, so it cannot add a curve
  afterwards. Reads report curves drawn in Live's UI.
- In the `.als` a curve is `CurveControl1X/1Y/2X/2Y` on the start event's `FloatEvent`, the same
  four numbers as `x1, y1, x2, y2`. One Option-drag in Live's editor gave `0.953125, 0.015625,
  0.984375, 0.046875`, a steep ease-in; `0.5` on all four is a straight line.
- **Event values on dB parameters read back as linear gain.** `create_event` and `value_at_time`
  use the parameter's value (Track Volume, Operator Volume: 0.2 / 0.8), but `events_in_range`
  answers 0.0191 / 0.7943, i.e. −34.4 / −2.0 dB, which is what `str_for_value` shows for 0.2 / 0.8.
  Tone, Pan and Transpose read back unchanged. Quantized parameters round on write (Transpose
  12.5 → 12).
- Reads see a write in the same handler call.
- **During playback the envelope drives the parameter**: `value` follows the clip position (Track
  Panning −1 → 1 over a 4-beat loop, sampled about every half beat) and `automation_state` is 1.
  After stop the parameter keeps its last value.
- **Undo:** wrap each gesture in `song.begin_undo_step()` / `end_undo_step()`: one `song.undo()`
  then reverts exactly that gesture and `redo()` restores it (envelope events and warp markers
  alike). Ungrouped, one `song.undo()` after three `create_event` calls left all three in place.
- The `.als` stores a hidden first event at `Time="-63072000"` holding the envelope's starting
  value; `events_in_range` does not return it.
- **Modulation envelopes are invisible and unwritable.** A clip whose only envelope is Pan
  *modulation* (drawn in Live with the envelope's Modulation switch) reads `has_envelopes` True
  while `automation_envelopes` is empty and `automation_envelope(panning)` answers `None`. No
  `Clip` or `DeviceParameter` method names modulation, so everything above is automation mode
  only. In the `.als` the two differ only by target: a `ClipEnvelope` points at the parameter's
  `AutomationTarget` or at its `ModulationTarget`, with the same `FloatEvent`s; the modulation
  values are bipolar offsets (−0.497 … 0.577 on Pan). Push 3's bridge
  (`Clip.insert_automation_step(parameter, start, length, value)`) and the Extensions SDK (no
  envelopes at all) don't reach them either.
- **Modulation behavior is available through Max's `live.modulate~`** (measured 2026-09-27 with a
  throwaway audio effect: one float `live.dial` "Mod" −1..1 into `live.modulate~`, aimed by
  `live.path` at `live_set this_device canonical_parent mixer_device panning`; the prototype is
  `owner/Modulation Test.amxd`). It offsets the target around its knob without taking it over:
  the pan knob read 0.0 throughout while the output balance moved; pan knob +0.5 with Mod −0.25
  came out centered; on a bipolar parameter the offset is `Mod × (max − min)` (Mod −0.5 → full
  left). A clip automation envelope on the Mod dial (written from Python as above) then gives
  per-clip modulation: Mod followed the envelope and the balance swept with it, looping with the
  clip, the pan knob untouched.

## SimplerDevice.Sample

- **`slices`**: the listener is documented but does not fire when Live recomputes the list (a
  sensitivity or playback-mode change). The surface cascades from the source attributes instead
  (ADR-354).

## DeviceParameter

- **`is_enabled` is False while a macro holds the parameter**, and a `value` write then raises
  `RuntimeError: Value cannot be set, the parameter is disabled` (2026-09-07, 12.4.15b1;
  `RackDevice.macros_mapped` says which macro; ADR-428).
- **`state` (0 live, 1 no effect) follows the controls Live greys out, not the ones it swaps**
  (Auto Filter, 13.0b28, 2026-11-29, stepped through its ten filter types): it flips Filter
  Morph, Filter Slope, Morph Slope, Circuit, and Resonance (1 in Resampling only), but reads 0
  for Frequency, Control, Pitch and Formant in every type, though the panel draws Control only
  in DJ and Pitch and Formant only in Vowel. What a type plays is what the panel draws: read
  it with the device shown in Live's device view through the AX helper's `dump`, where the XY
  display names its pair (`AXSlider` "Filter Frequency, Filter Resonance"; DJ "Filter Control,
  Filter Resonance"; Vowel "Filter Pitch, Filter Formant"; `autoFilterParams.ts`).

## RackDevice

- **`macros_mapped`**: one flag per macro slot (16), True where a mapping exists; the per-macro
  companion of `has_macro_mappings` (Live 12; 2026-09-07).
- **`view.selected_drum_pad` is settable** with a `DrumPad` object
  (`view.selected_drum_pad = rack.drum_pads[36]`, 2026-09-07); it retargets the Move knob lane.
- **A button macro shows only in its labels** (Live 13.0b32, 2026-12-30). Live 13 can draw a
  macro as a button and saves it as `<MacroAppearance.N Value="1" />` beside
  `MacroDisplayNames.N` (0 a knob). Neither `RackDevice` nor `DeviceParameter` has a member for
  it, and `is_quantized` stays False with `min..max` 0..127, but `str_for_value` reads "Off"
  up to 63 and "On" from 63.5, where a knob macro reads a percentage or its target's units.
  Not measured: what a knob macro mapped to an on/off control alone reads, and which listener
  fires when the appearance changes (ADR-590).
- **A mapped macro nobody renamed takes its target's name** (13.0b32): `name` "Device On",
  `original_name` "Macro 1", and still "Macro 1" in the file's `MacroDisplayNames.0`.
- **`macros_mapped` has 32 flags in Live 13**, one per macro.
- **Live 13's files wrap the chain selector's parameter in a `<Timeable>`** and give a macro
  mapping's range as a `<MappingCurve>` (`OutMin`/`OutMax`, `InMin`/`InMax` and breakpoints
  0..1), not a `<MidiControllerRange>`. `MacroMappingMode` is Remote or Modulation, not the
  button.
- **No ungroup.** `RackDevice`, `Chain`, `Track` and `Song` offer nothing that groups or
  ungroups (`py_introspect`, 12.4.25b1, 2026-11-02). It can be done by hand: `Song.move_device`
  each chain device onto the track behind the rack, then `Track.delete_device` the empty rack.
  Measured that day on two single-chain racks in a throwaway set:
  - **An Audio Effect Rack ungroups cleanly.** Every parameter value came out unchanged (27 of
    27 on a Delay). Macro mappings go with the rack: the Max device's `Pattern`, held by a macro
    (`is_enabled` False), came out free. Chain volume, pan and mute go too, with no warning
    (that chain sat at 0 dB, 0.85, so nothing moved).
  - **An Instrument Rack cannot be ungrouped that way.** `Song.find_device_position(device,
    target, index)` returns where a move would land without making it, and answered `-1` for
    the rack's Operator at every track index, on another track and in another rack's chain: the
    rack is the track's instrument, and a track holds one. Its effects can come out, but never
    ahead of the rack (asked for index 0, it answers 1).
  - **The moves and the delete leave no undo step on their own.** Three bare calls, then four
    `song.undo()`s: each undid an older step of the user's on the other track. Wrapped in
    `begin_undo_step()` / `end_undo_step()` they are one `Custom Action`, and one undo of a
    move plus the rack's delete put the whole rack back: its chain, devices in order, macro
    values and chain volume.

## Chain (a drum pad's chain)

- **`insert_device`**: the same contract as `Track.insert_device`, measured on a `DrumChain`
  (2026-09-10): it lands in the chain in the same call, fires the chain's `devices` listener, and
  causes no track structural change.
- By contrast `browser.load_item` with the pad and the chain's last device selected lands the
  preset on the track every time; `Song.move_device(device, chain, index)` then moves it in (two
  undo steps: "Insert Device" + the move as a "Custom Action"). Since ADR-437 the surface avoids
  the move: with `Track.View.device_insert_mode` written 1 or 2 for the call, `load_item` lands
  the preset in the chain (2026-09-14, every time). The move is the fallback for a Live without
  the property, and **undoing a `move_device`d Max device aborts Live** (`Fatal Error:
  ADeleteAction::Do`, grouped in one undo step or not, from `song.undo()` or the Edit menu), while
  a chain-landed load undoes as a plain "Insert Device".
- **A MIDI effect lands at the track's index 0, ahead of the instrument** (2026-09-11, with a
  Random and a Chord), so the rack's path shifts by one until the move, which tears down
  path-keyed subscriptions on it. Live accepted an end index for the MIDI effect and placed it at
  chain index 0 regardless.
- The wire addresses a drum chain's devices as `tracks/N/devices/M/pads/<note>/devices/K`
  (protocol 3.8.0, note-keyed, never the reserved `chains/<index>`); see
  [wire-protocol.md](wire-protocol.md) §2.6.

## DrumPad

- **`note`** is the runtime MIDI note. The `.adg` stores the pad as `ReceivingNote = 128 − note`.

## DrumCellDevice

**Measured 2026-09-07, Live 12.4.15b1 (ADR-428):**

- 40 parameters. The continuous ones are **normalized 0..1 at the LOM** (`min` 0, `max` 1)
  whatever the panel displays; `Transpose` is the exception at −48..48; enums (`FX Type`, playback
  modes) are ints.
- Live's own macro → parameter fan-out **interpolates linearly in that LOM space** (a macro at 0 /
  .25 / .5 / .75 / 1 lands the cells at the same fractions), so a surface-side fan-out needs no
  curve table: `value = min + t·(max − min)` is exactly what Live does.
- Under a busy control thread a read-back can lag one write behind for a pass (it returns the
  pre-write value).
- `OriginalSimpler` (33 parameters) and `MultiSampler` carry `Transpose` at −48..48 too.
  **`MultiSampler`'s parameter list is dynamic**: a switched-off section contributes only its On
  switch (43 → 70 parameters when `F On` is set; 108 with Osc / Pitch env / Filter on), so indices
  shift per toggle and names don't. Resolve by name and hold the `DeviceParameter` objects.
- Reading a pad's chain (`drum_pads[n].chains[0].devices[0]…`) costs ≈600 ms of Live's control
  thread per call.

**Measured 2026-09-15, Live 12.4.15b2 (ADR-428 addendum): a preset load into an existing Drum
Rack.** One 32-pad kit loaded over another with `prepare_for_preset` in replace-instrument mode,
reading `_live_ptr` either side of the load:

| | Across the load |
|---|---|
| the rack device, every `DrumChain`, every `drum_pads[n]`, every `DrumCell` | **same object** |
| every `DeviceParameter` | **same object**: 16 of 16 Decay parameters, identical raw pointers |
| the chains' own `devices` listeners | **never fire** |
| the rack's `drum_pads` / `chains` listeners | fire |
| the rack's `name`, every chain's `name`, every cell's `name` | **change** (the rack takes the preset's name) |
| the parameters' values | the new kit's |

So **LOM identity cannot detect a kit swap**: Live re-points the same objects at new samples
rather than building new ones, and nothing watching a chain's device list hears it either. A name
is the only observable difference. The load itself took 3.5 s for 32 vocal samples (prepare ack)
and logged a `control-thread hiccup` of the same order.

## A device preset's saved values against the LOM (2026-10-25)

What a native device's `.adv` saves beside what the LOM reports once it is
loaded — measured by loading one preset of each class onto a track, dumping
it and deleting it (`owner/probes/preset_measure.js`; Live 12.4.15b7). The
device controls read these (`device-panel/deviceControls.ts`, ADR-479,
tested against the same numbers in `deviceControls.presets.test.ts`).

- **Shape:** Live 13 writes `<MacroMappingMode Value="0" />` between `LomId`
  and `Manual`, inside a Max parameter's `<Timeable>` too (4,522 of the rig's
  18,840 presets, 2026-11-29); a file saved before it has none. Read both.
- **Order:** a native device saves its parameters (`<Name><LomId/><Manual
  Value/>`) in the order the LOM lists them, Device On first — true for
  Auto Filter, Echo, Hybrid, Channel EQ, Chorus-Ensemble, Drum Buss,
  Saturator, Glue, Beat Repeat, Random, Compressor, Gate, Multiband,
  Redux, Pedal, Phaser-Flanger, Shifter, the MIDI effects. **Not** Auto
  Pan Legacy (16 saved, 13 on the LOM) or Utility (14 against 12): map those
  by name.
- **Units:** many are the same number; the rest are display units:
  - Auto Filter Frequency: Hz → `log(hz/20)/log(1000)` (169.668594 → 0.3095238).
    Live 13's files (2026-11-29, read, not loaded): `Filter_VowelPitch` in st as the LOM
    (-36..36; Vocal Quivver 12), `Filter_VowelFormant` as is, `Filter_DjControl` -1..1 against
    the LOM's 0..1: the default preset saves 0 where a fresh device's Control is 0.5 ("0.0 %"),
    as it does for LFO Morph and Env Amount.
  - Echo L Time: seconds on Live's own rail (0.375 → 0.5653; sampled,
    `presetCurves.ts`); Feedback a fraction of 150 % (0.6071 → 0.4048).
  - Hybrid Decay: seconds (`hybridReverbParams.decayValue`, 0.514 → 0.1667).
  - Channel EQ: gains as linear factors on ±15 dB (shelves) and ±12 dB
    (mid) rails (4.158 → 12.4 dB → 0.9134); Mid Freq Hz on 120 Hz..7.5 kHz, log.
  - Chorus-Ensemble Rate: Hz on Live's rail (0.66 → 0.373; sampled).
  - Saturator: Drive dB on ±36 (0 → 0.5), Output dB on -36..0 (0 → 1).
  - Auto Pan Legacy Frequency: Hz, `0.05 · 1800^v` (1.00 → 0.3997).
  - Utility Output is the file's `Gain`, a linear factor (1 → 0 dB → 0).
  - Pedal: Gain is Drive (2), 0..1 as saved; Output dB, Mid Freq 0..2 too.
  - Gate: Threshold a linear factor, Live's rail in dB (sampled, -70 dB → 0);
    Release ms, `0.1 · 30000^v` (15 → 0.486). Attack ms and Floor dB as saved.
  - Compressor: Threshold a linear factor on the same rail as Gate's (Live's
    labels agree at every quarter; 1.995, +6 dB → 1).
  - Phaser-Flanger (2026-10-26): LFO 1 Freq is 0..1 on Live's rail
    `0.01 Hz · 4000^v`, the file in Hz (0.1486 → 0.3254); Feedback 0..1,
    Live's 99 % at 1 (saved 0 → 0, the one point measured).
  - Auto Pan-Tremolo (AutoPan2, 2026-11-06, Live 12.4.25b1): saved in the
    LOM's order, as saved but LFO Freq, Hz on `0.1 · 600^v` (1 → 0.3600).
    LFO Mode picks the rate's parameter: 0 Rate (Freq), 1 Time, 2-4
    Synced (0..21, 8 bars .. 1/64), 5 16th (1..64). A fresh insert takes
    the User Library default (on the rig: Tremolo, 16th, 2/16).
  - EQ Eight (Eq8): eight bands of ten parameters from index 4, each an A
    half (On, Type 0..7, Frequency, Gain, Q) and a B half used only in
    L/R or M/S. Frequency 0..1 is `10 Hz · 2200^v`, Q 0..1 `0.1 · 180^v`,
    Gain -15..15 dB as the LOM. The file saves every band as `IsOn`,
    `Mode`, `Freq` (Hz), `Gain`, `Q`, band by band, A before B, so the
    names repeat: band b's A half is each name's (2b - 1)-th occurrence
    (Bancroft Studio Resonances: band 3 2548.2 Hz → 0.7199).
  - Delay: Sync and the 16th step (0..7: 1, 2, 3, 4, 5, 6, 8, 16) as
    saved; L Time seconds on Live's rail (sampled, 1 ms .. 5 s, 0.375 →
    0.5954); Feedback a fraction of Live's 95 % top (PingPong v 8: 0.6 →
    0.6316).
  - Limiter: every level 0..1 on Live's dB rails (Gain -24..24, 0 dB at
    0.5; Ceiling, Threshold, Output -24..0). No preset of it on the rig.
  - Redux: Sample Rate Hz on Live's rail (sampled; 40 kHz → 1, 3.99 kHz at
    0.5); Post-Filter -4..4 → `(v + 4) / 8` (0 → 0.5).
  - Shifter: RM Coarse Hz, `1 · 10000^v` (1 Hz → 0); Mode as saved (2 Ring).
  - Multiband Dynamics: Below Ratio (Mid) -3..1, Below Threshold (Mid) dB
    and Output dB, all as saved (0 → 0, -27.125 → -27.125).
  - Roar (2026-11-07, not loaded: no Roar preset sits where Live's browser
    loads from, only the Core Library): Drive saves as `Input_InputGain`, a
    linear factor, onto a 0..1 rail Live labels -24, -12, 0, 12, 24 dB at
    each quarter, so `(20·log10(g) + 24) / 48` (Basic Mid Side 1.41254 →
    0.5625); Dry/Wet as `Output_DryWet`, as is. Its routing mode is not a
    parameter: the device property `routing_mode_index`, settable with a
    listener, over a fixed `routing_mode_list` (Single, Serial, Parallel,
    Multi Band, Mid Side, Feedback, Delay).
  - The MIDI effects, as saved: Velocity Random **0..64** (not 0..127),
    Out Hi/Low 0..127; Arpeggiator Synced Rate 0..13, Gate **1..200** %
    (its preset saves the device off), Free Rate ms on `10 · 100^v`
    (20 → 0.1505); Chord Shift1..6 -36..36 st, Velocity1..6 0.01..2
    (1.0 % .. 200 %; 1 → 1, 2026-10-27); Random Chance 0..1
    (its Interval saves as `Scale`).
  - Glue Threshold/Makeup, Drum Buss, Beat Repeat and Random Chance, every
    Dry/Wet: as saved.
- **Racks** (`.adg`): `<GroupDevicePreset>` wraps the rack; its own
  `MacroControls.<n>` come before any nested rack's and are
  `parameters[n + 1]` value for value (0..127, the Guitar rack), named by
  `MacroDisplayNames.<n>`.
- **Max devices** (`.amxd`, 2026-10-26): the file is the `ampf` header (type
  code `aaaa` audio, `mmmm` MIDI) and its patcher JSON; a frozen device
  (`mx@c`) embeds its patchers among its files. Each `live.*` box saves
  `parameter_initial`, and Live opens the device at it: Pitch Shift (then the Octave) Mix 100,
  Comb Tune 0 and Mix/Feedback 17.58, Blur Mix 0, Note Chance 100,
  GlitchLoop Dry/Wet 35.7033 (loaded, dumped, deleted). Live names each
  parameter by its `parameter_shortname`, not its long name: Blur's "Loop
  Rate" is "Rate", GlitchLoop's "DryWet" is "Dry/Wet", "Restart on Play"
  is "Restart". A patch can set a value on load: Blur's Rate opened at
  92.4, not the 22 the file saves.
- **A loaded preset's device takes the preset's file name** (Disco
  Filter.adv → an `AutoFilter2` named "Disco Filter"), which is how a drag
  on a browser tile finds the device its load landed. A hard link under
  another name loads under that name: the shelf's "Pitch Shift.amxd" was
  then a hard link of the repo's `Octave.amxd` and arrived as "Pitch Shift"
  (loaded, dumped, deleted, 2026-10-26: 1 Semitones -12..12, 2 Mix 0..100,
  3 Tone 0..100, 4 Response 0..2, 5 Quality 0..2). The repo copy is gone
  since ADR-498 (2026-11-01) and the device is named Pitch Shift in the app;
  "Octave" stays an alias in `devicePresets.ts`, so saved sets still match.
- **Random** (MidiRandom, read off the set's "Random Octave" with
  device_dump, 2026-10-26): 1 Chance 0..1, 2 Choices 1..24, 3 Interval
  1..24, 4 Sign 0..2 (Add, Sub, Bi), 5 Mode 0..1 (Rnd, Alt), 6 Use Current
  Scale 0..1. The same day `device/load` of `Random.adv` onto a MIDI track
  added nothing and reported no error, twice (cause not found).
- **Grain Delay** (GrainDelay, read off the set's own with device_dump,
  2026-11-11): 1 Spray 0..1 (0–500 ms), 2 Frequency 0..1 (1–150 Hz), 3
  Pitch -36..12 semitones (not quantized; labels "-12.0", "0.00", "7.00"),
  4 Random 0..1, 5 Feedback 0..0.95 ("0.0 %" .. "95 %"), 6 DryWet 0..1,
  7 Delay Mode 0..1 (Off, On), 8 Beat Delay 0..7 (1 2 3 4 5 6 8 16), 9
  Beat Swing ±0.333, 10 Time Delay 1..128 ms. Its preset files' saved
  values are not measured.
- **A Max device saved as an `.adv`** (Pitch Hack) keeps each Live
  parameter as `<MxDIntParameter>` / `<MxDFloatParameter>` with its
  `ShortName` and, under `<Timeable>`, its `Manual` value: Dry / Wet 100,
  Rate 10 on the rig's preset.

## Quantization values

Writing `Song.clip_trigger_quantization` leaves no undo step (13.0b32, 2026-12-18: eight writes on
top of a tempo edit, one `undo()` took back the tempo).

`Song.clip_trigger_quantization` (launch quantization), in Live's order, coarse to fine:

| Value | | Value | |
|---|---|---|---|
| 0 | None | 7 | 1/4 |
| 1 | 8 Bars | 8 | 1/4T |
| 2 | 4 Bars | 9 | 1/8 |
| 3 | 2 Bars | 10 | 1/8T |
| 4 | 1 Bar | 11 | 1/16 |
| 5 | 1/2 | 12 | 1/16T |
| 6 | 1/2T | 13 | 1/32 |

`Song.midi_recording_quantization`: 0 None, 1 1/4, 2 1/8, 3 1/8T, 4 1/8 + 1/8T, 5 1/16,
6 1/16T, 7 1/16 + 1/16T, 8 1/32.
