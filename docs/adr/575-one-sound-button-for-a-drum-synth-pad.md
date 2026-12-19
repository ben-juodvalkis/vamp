# ADR-575: One Sound button for a Drum Synth pad

## Status
**Accepted** (2026-12-19), for testing on the rig. Supersedes ADR-574's
pad-sound decision (the six pad-only functions and the Model section); the
rest of ADR-574 stands.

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
  are reached in Live only.
- A type or model a later Live adds reads as no sound: the button dims for
  that pad until the list on both sides is extended.
- Each side's test checks its list against the dump, and the interface's
  checks it against the surface's, since a list out of order would load a
  different drum than the button names.
- The surface half runs after a Live restart. Until then the button is dim.

## Tags
`drum-rack`, `drum-synth`, `virtual-macros`, `central-view`, `surface`
