# ADR-583: A track wears its amp's colour, and the amp view holds still

## Status
**Accepted** (2026-12-22). Extends [ADR-545](545-track-colour-is-the-instruments.md)
to amps; amends [ADR-581](581-guitar-and-bass-are-one-rack.md)'s view.
Since [ADR-586](586-one-audio-button-slides-out-guitar-bass-and-mic.md) the amps are separate
racks; the colors and names stand, and the view is for a set that holds the merged one.

## Context
ADR-545 colours a track by its instrument, so a guitar or bass track, which has
none, kept whatever colour it had. ADR-581's view changed its columns with the
amp, so every control moved on a switch.

## Decision
- **A track with no instrument wears its amp's colour**: orange for the guitar,
  purple for the bass (`vendors.amps`). The rack landing or its Guitar/Bass
  switch moving writes it, from the app or in Live. Opening a set writes nothing.
- **An audio track's name follows the switch**: Bass on the bass, Guitar on the
  guitar, over whatever it was called. A MIDI track keeps its name. Tracks are
  known by position, so a name that changed along with the amp is another track
  sliding into the place, and is kept.
- **The view's sections never move.** Amp, Gain, the middle, and Tone at the
  right, its three knobs in one column. The middle is the Spring/Room and
  Tremolo pads on the guitar, and Bass Mix across the same width on the bass.
- **The effect rows' Guitar/Bass place reads Guitar in orange or Bass in
  purple** once a rack is loaded; its slider is Gain on both.
- **One Gain, macro 1, for both amps**, in the view and on the tile. The rack
  sends it to both.

## Consequences
- A colour picked or a name typed by hand on an amp track goes at the next switch.
- An instrument's colour wins over an amp's on the same track.
