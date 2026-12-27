# ADR-586: One Audio Button Slides Out Guitar, Bass and Mic

## Status
**Proposed** (2026-12-23), on trial with [ADR-585](585-a-sidebar-button-slides-out-its-folders.md).
Supersedes [ADR-581](581-guitar-and-bass-are-one-rack.md); amends
[ADR-578](578-guitar-bass-and-mic-in-the-sidebar.md) and
[ADR-583](583-a-track-wears-its-amp.md). Interface only.

## Context
Guitar and Bass became one rack so that one sidebar button could reach both
amps. With the slide-out, one button can offer each by name, so Ben asked for a
single audio button and the separate amps back.

## Decision
- **An audio button can slide out tracks of its own**, each with a name, an
  input and an effect, set up in Settings → Sidebar on the button's page. A Mac
  with no saved list starts with one, Audio: Guitar, Bass and Mic.
- **The touch makes the audio track; the lift says what it is.** Lifting on
  Guitar names the track, sets its input and loads its amp. Lifting on the
  button makes the button's own track: plain, unless set up otherwise.
- **Choosing the same again before recording stays on that track.** A different
  choice is a new track, except that a plain one takes it on.
- **The amps are `Guitar.adg` and `Bass Amp.adg` again**, each with its own chip
  in the palette, tile and view. The audio track's one amp place in the effect
  rows shows the Bass Amp where the chain has that and no Guitar, else the Guitar.
- **`GuitarBass.adg` still works in a set that holds it**, with its Amp pair,
  and loads as the Guitar where there is no `Guitar.adg`.
- A track still wears its amp's name and color (ADR-583).

## Consequences
- An audio button's effect loads when the finger lifts, not when it lands.
- The Bass Amp is loaded from the sidebar or the palette, not from the effect
  rows, whose empty amp place loads the Guitar.
- The phone has no slide-out, so there the button makes only its own track.
- Audio buttons saved before this keep working as they were.

## Tags
`browser`, `audio`, `gestures`, `effects`, `settings`
