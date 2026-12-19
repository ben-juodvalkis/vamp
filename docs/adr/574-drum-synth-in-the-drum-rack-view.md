# ADR-574: Drum Synth in the Drum Rack view

## Status
**Accepted** (2026-12-19), for testing on the rig. Extends ADR-428. Its
pad-sound decision (the six pad-only functions and the Model section) is
superseded by [ADR-575](575-one-sound-button-for-a-drum-synth-pad.md).

## Context
Ben asked for control of the Drum Synth devices in his open set (`80s Drum
Synth Kit`, sixteen pads, each a Drum Synth) the way the Drum Rack view
controls a kit of Drum Samplers. Until now a Drum Synth pad was an unknown
class: the kit drew Trnsp, Gain and a card naming the class, and Trnsp and
Gain moved nothing.

Measured on the rig (the dump is
`docs/reference/instruments/dumps/Drum_Synth.json`): a Drum Synth lists the
same 57 parameters whatever it plays. `Sound Type` picks one of nine types,
each type has its own model chooser (`Kick Model` … `FX Model`), and each
model owns up to three knobs and at most one switch, named after it
(`Kick 90x Attack`, `HiHat TR Type`). Seven parameters are shared by every
model: `Transpose` (−24..24), `Tune`, `Decay`, `Color`, `Volume` and the two
mod amounts.

Three options were put to Ben; he chose the first: Drum Synth as a fourth
pad type in the Drum Rack view, over a view of its own per pad and over
leaving it to the pad's chain.

## Decision
- **`DrumSynth` is a bound pad class.** `pitch`, `decay` and `gain` bind its
  `Transpose`, `Decay` and `Volume`; four new kit functions are its own:
  `tune`, `color`, `volMod`, `timbreMod`. They fan out, keep each pad's
  deviation and follow hand edits like every other `t` function. The census
  lists the four only on a kit that has a member for them, so a 92-pad
  sampler kit's census stays under the datagram cap.
- **A pad's sound is pad-only.** `synthType`, `synthModel`, `voice1` …
  `voice3` and `voiceMode` exist as `vm.pad.<note>.<fn>` rows alone: which
  parameters they are differs from pad to pad, so there is no kit value, a
  kit write is refused, and the census does not count them. The surface
  resolves them per pad from a table of types and models
  (`drum_synth_models.py`) and resolves again when a pad's type or model
  changes, here or in Live.
- **The view draws a Drum Synth row** on the face every kit shares: Kit
  (Trnsp on ±24, Gain over Tune) · one Decay × Color pad · the two mod
  amounts · Model. No Filter pad: a Drum Synth has none.
- **The Model section is the held pad's.** Hold or latch a pad and it shows
  that pad's type (a picker of the nine), its type's models (one button
  each) and the model's own knobs and switch under Live's names with the
  model's name dropped ("Attack", "Bend"). With nothing held it says to hold
  a pad. Every other control follows the view's rule: the kit with nothing
  held, the held pads otherwise.
- **The names are a table on both sides**, checked against the dump in each
  side's tests, so the census carries nothing per model.

## Consequences
- A kit of Drum Synths answers Trnsp, Gain and the Permute octave step, which
  it ignored before. Its Trnsp stops at ±24; a mixed kit's sampler pads still
  reach ±48 while the Drum Synth pads rest at their rail.
- Not drawn: the two mod sources (Velocity / Slide).
- `Material` (Marble / Wood / Plastic) is taken to be the Marbles model's from
  where Live lists it; not checked against Live's own panel.
- A rack whose own macros are mapped still gets the macro grid, and a kit
  wrapped in an Instrument Rack still opens the Instrument Rack view. The
  kit this was asked for is both (its Drum Rack maps Reverb and Reverb
  Style, inside an Instrument Rack), so it shows the new row only once those
  two rules are revisited.
- Whether Live renames a pad's chain when its type changes is not measured:
  a tile may keep its old name after a type change.
- The surface half runs after a Live restart.

## Tags
`drum-rack`, `drum-synth`, `virtual-macros`, `central-view`, `surface`
