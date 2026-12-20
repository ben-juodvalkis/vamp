# ADR-575: One Sound button for a Drum Synth pad

## Status
**Accepted** (2026-12-19), for testing on the rig. Supersedes ADR-574's
pad-sound decision (the six pad-only functions and the Model section); the
rest of ADR-574 stands. The button and its list became two buttons the same
day, and a sound's own knobs came back for one sound at a time (addenda
below).

## Context
ADR-574 gave the Drum Synth row a Model section: a held pad's type, its
type's models, and the current model's own knobs and switch. Its controls
changed name and number with every sound, and it was empty until a pad was
held. Ben asked whether the controls could be the same across models, "like
just a button to switch drum type", and chose one button over keeping the
changing knobs.

Seven parameters are shared by all 25 of Drum Synth's sounds (Transpose,
Tune, Decay, Color, Volume and the two mod amounts). The other 34 knobs and
3 switches each belong to one sound.

## Decision
- **The row is the seven shared controls and one Sound button.** Nothing on
  it moves, renames or dims when a sound changes.
- **A sound is one number.** A pad's type and that type's model are one
  pad-only function, `vm.pad.<note>.sound`, 0..24: the types in Live's
  order, each type's models in theirs. The surface sets both of Live's
  choosers from it in one write, the model first, so a pad goes from the old
  sound straight to the new one and never plays a third between them. It
  replaces `synthType`, `synthModel`, `voice1` … `voice3` and `voiceMode`,
  which are gone from the wire.
- **The button needs no finger on a pad.** It is the held or latched pad's
  sound, else the pad selected in Live, whose label is in its header. With
  several pads held a choice lands on all of them.
- **A tap opens every sound**, a column a type; one tap picks and closes.
- **A sound chosen in Live** re-emits that pad's row.

## Consequences
- The knobs a sound has to itself (Click, Bend, Snap …) and the 3 switches
  are reached in Live only (until the last addendum).
- A type or model a later Live adds reads as no sound: the button dims for
  that pad until the list on both sides is extended.
- Each side's test checks its list against the dump, and the interface's
  checks it against the surface's, since a list out of order would load a
  different drum than the button names.
- The surface half runs after a Live restart. Until then the button is dim.

## Addendum: two buttons, no list (2026-12-19)
Ben, on seeing the list: "Rather than that popup for sound types let's just
have two buttons. One to cycle kick snare clap etc and another to cycle
sub-types."

- **Type over Model**, round like the Clip view's one-shots, each showing what
  it is on. A tap steps to the next: Type through the nine types, Model through that
  type's own. Both go round, and both act on the same pad the one button did.
- **Going round the types comes back to the pad's own model.** The view
  remembers each pad's last sound of each type while it is open; a type the
  pad has not been on there starts at its first model.
- The wire is unchanged: a step is a write of `vm.pad.<note>.sound`.
- With several pads held, all of them take the sound the last one pressed
  steps to.

## Addendum: one pitch slider, Transpose and Tune together (2026-12-19)
ADR-574 drew Drum Synth's `Tune` (a continuous -100..100 %) as a knob under
Gain, beside Trnsp, its `Transpose` in semitones. Ben asked why both, and
chose "just use slider for consistency"; the knob and its `vm.tune` row went,
and Gain stands in the middle of its column as on a Simpler kit. He then saw
that a model shows one of the two and never both, and asked to combine them.

**Which model uses which** was read off Push's own Drum Synth bank (Live
13.0b32): `Tune` on Snare TR and Acoustic, Rim TR, Zapp, the three hi-hats,
Clap TR, both cymbals and Cow TR; `Transpose` on the other fourteen. The LOM
says nothing: all 57 parameters read as enabled on every sound. That the
other one is ignored is not measured by ear; it is what Live's and Push's
panels imply, and Ableton's own kits and presets leave it at odd values
(`Transpose` -6 under every hi-hat of the 80s kit).

- **Trnsp is the pad's pitch, whichever it is.** -24..24 is `Transpose` in
  semitones, or the whole of `Tune`, so on those eleven a step is about 4 %
  and an octave (the ±12 buttons, Permute's pitch lane) is half of `Tune`'s
  travel. What that is in semitones is not measured.
- **Both are written, the one in use is read.** A sound changed from the
  interface carries the pad's pitch over first, so Trnsp stays put as Decay
  and Color do, and a Permute step held across a change of sound is let go
  wherever the pad went.
- Not done: the number on the slider is its own -24..24, not Live's percent.
- **A Tune between two steps keeps its place (same day).** Ableton's kits tune
  pads finer than a step (the 80s kit's clap stands at 8.27), and the first
  move of Trnsp rounded each to a whole one for good. Trnsp still moves by
  whole steps and shows whole numbers, but the rest rides along: up and back,
  past the end of the travel and back, or round the Type button, and the Tune
  is where the kit had it. A Tune turned in Live sets a new one.

## Addendum: a Drum Synth on a track of its own (2026-12-19)
The row only appeared on a Drum Rack: a Drum Synth straight on a track was no
instrument to the app, so its track opened the clip view and listed it among
the effects. Ben had one in his set and asked for the view.

- **The same row, on the same cells** (`DrumSynthCentralView`), as one
  Sampler shares the Sampler kit's: "Kit" reads "Global", and Type and Model
  are the device's.
- **No surface in it.** It reads and writes Live's parameters by name, so it
  works on a running Live with no restart. Trnsp writes only the one of
  Transpose and Tune in use, where a kit writes both: the surface can put a
  gesture in one undo step and the interface cannot. A tap on Type or Model
  hands the pitch over first, so Trnsp stays put; a sound changed in Live
  shows what that sound's own parameter holds.
- **The octave is still the notes'.** The clip view's ±12 and Permute's pitch
  lane move the clip's notes here, as on any instrument that is not a kit (or,
  for Permute, a Simpler). Whether a Drum Synth follows the note it is played
  with is not measured.

## Addendum: a sound's own knobs, for one sound at a time (2026-12-19)
Ben asked whether the extra parameters show "when there's just one drumsynth,
or when a single pad is focussed", and chose that they should. The kit's row
keeps to what every sound has; with one sound in front of the hand there is
no reason to hide the rest.

- **When:** a Drum Synth on a track, always; a kit, while exactly one pad is
  held or latched. Nothing held, or several pads, draws the shared controls
  alone. A pad only selected in Live is not enough: the knobs beside it move
  the kit.
- **What:** up to three knobs and a switch, in a section under the sound's
  name between Decay / Color and Mod. Decay / Color gives up a column for it,
  so nothing else moves; Rim TR and the two cymbals have nothing of their own
  and leave the pad its width. A switch that is Off / On (the Digi hat's
  Lock) is lit while on; the TR hat's I / II and the Marbles' Material step on
  a tap, as Type and Model do. The hat's is Live's `HiHat TR Type`, named Mode
  here, beside a button already named Type.
- **On the wire** four pad-only functions, `voice1` … `voice3` and
  `voiceMode`, mean whatever the pad's sound has in that place, and read nil
  where it has nothing. One per parameter would be 37 rows a pad. The surface
  watches only the parameters of the sound playing, and re-emits all four when
  the sound changes.
- **`Material` is taken to be the Marbles'** from where Live lists it; it is
  the one control not named after its model.
- The single Drum Synth writes Live's parameters by name and needs no
  restart. A kit's pads need the new surface; until Live restarts, their own
  knobs are dim.

## Tags
`drum-rack`, `drum-synth`, `virtual-macros`, `central-view`, `surface`
