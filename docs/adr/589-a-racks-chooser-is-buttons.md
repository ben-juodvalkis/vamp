# ADR-589: A rack's chain chooser is a set of named buttons

## Status
**Accepted** (2026-12-30). An Instrument Rack's live chain names need a Live
restart (surface change); the buttons work without it from the rack's file.
Amends ADR-532's panel for a rack that has a chooser.

## Context

The Discovery Series racks (36 of them) hold each articulation of an
instrument on its own chain, and an Articulation macro mapped to the chain
selector picks one. Vamp drew that macro as a knob: nine named things on an
unmarked dial. Ben asked for buttons, and for a general system, since many
more libraries are being converted.

Live's Python API names a rack's chains but gives neither their
chain-selector zones nor which macro is mapped to the selector. The rack's
preset file has both.

## Decision

- **A chooser is found by what the rack does, not by a name.** The server
  reads the rack's `.adg` (found by the rack's name in Live's index, as
  variation names are, ADR-531) for the macro mapped to the chain selector,
  that mapping's range, and every chain's zone (`GET /api/rack-chooser`).
  Any macro, under any name, in an Audio Effect or Instrument Rack.
- **Live corrects the file.** A file counts only while its macro has the
  name Live gives that macro and it holds as many chains as Live does;
  labels are Live's current chain names (the `chain_names` row, now on
  every chain rack).
- **With no file**, a macro named in `ui.rackChooserMacros`
  ("Articulation") is taken to spread evenly over the chains Live names, as
  Live's Distribute Ranges Equally does.
- **What is not a chooser stays a knob:** zones that overlap or crossfade
  (the macro blends), fewer than two choices, or more than 24. A chain that
  spans the whole selector always sounds and is not a choice; chains sharing
  a zone are one choice, their names joined.
- **No macro on the selector:** the buttons write the Chain Selector itself.
- **The view:** one segmented tab, the chain playing ON's block, in its
  macro's place, and the rack's other named macros as knobs beside it. A
  rack with no chooser keeps ADR-532's panel. A tap writes the middle of the
  chain's zone.

## Consequences

- A newly converted library needs nothing here: map a macro to the chain
  selector, name the chains, save the rack where Live indexes it.
- A nested rack's own selector is not offered on the outer rack.
- A rack whose zones were edited in Live after loading, with the number of
  chains unchanged, keeps the file's zones until it is saved.
- Drum Racks are untouched: each stroke has a pad.

- Live 13's files are read too (2026-12-30): they nest the selector's mapping
  deeper and save its range as a curve. A bent or stepped curve stays a knob.

## Tags
`racks`, `macros`, `central-view`, `articulations`, `wire-protocol`
