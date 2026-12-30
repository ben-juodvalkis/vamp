# ADR-591: A rack's macro names make its XY pads

## Status
**Accepted** (2026-12-30). Interface only; no Live restart. Extends ADR-456
(the "XY" prefix) and amends ADR-532's panel for a rack that has a pad.

## Context

Ben wants layouts of their own for various racks, Mysteria first (its 42
racks have four macros: X, Y, Attack, Release), and attack and release on one
pad in general. A layout kept in the macros' names travels with the rack, is
edited in Live and cannot drift from it, as a file of layouts would.

Read off the 5,343 racks under the sidebar's folder: no rack but Mysteria's
has a macro whose first word is X or Y, and 1,119 have Release right after
Attack. ADR-454 dropped pairing by a shared first word because it guessed from
names not written for it; these rules only take names that say what they are.

## Decision

- **"X ..." and the "Y ..." right after it are one pad**, titled by the rest
  of both names ("X Cutoff", "Y Reso": Cutoff/Reso). A bare "X" and "Y" too.
- **"Attack" and the "Release" right after it are one pad** with no prefix,
  attack across and release up, as the compact envelopes are (ADR-546). A word
  in front must be the same on both: "Legato Attack" and "Legato Release".
- **"XY ..." twice still pairs**, in order and not only as neighbours (ADR-456).
- **Neighbours means the next macro number.** A lone half, or a pair with
  anything between, stays knobs, so a full ADSR keeps its four.
- **A switch (ADR-590) or the chooser's macro (ADR-589) is never half of a
  pad.**
- **Both rack views draw them** (`RackMacroPanel`): pads first at the panel's
  height, two columns each, then the other named macros. A rack with no pad
  keeps Live's panel.

## Consequences

- Renaming a macro in Live changes the layout at once.
- A rack with a pad no longer has its macros where Live has them.
- The chain cell keeps knobs: it is a window on Live's panel (ADR-532).
- Cutoff beside Reso (76 racks) could join the known pairs; not done.

## Tags
`racks`, `macros`, `xy-pad`, `central-view`, `naming`
