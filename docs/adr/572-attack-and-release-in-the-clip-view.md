# ADR-572: Attack and Release in the Clip view

## Status
**Accepted** (2026-12-18). Surface and interface; needs a Live restart.

## Context
Clip Envelope is a Max for Live audio effect that shapes the volume of every
note or transient of the playing clip, following its groove. Ben wanted its
two controls in the Clip view, with the device put on the track by using them.

## Decision
- The Clip view ends in a column of two knobs, Attack over Release, on MIDI
  and audio tracks alike.
- A track has no Clip Envelope until a knob first moves. Until then they are
  dimmed and read the device's defaults (Attack 0, Release 100), where it
  changes nothing. The first drag loads it, and what the drag reached is
  written when Live shows it, as Random Start does.
- It lands ahead of the track's audio effects: first on an audio track, right
  after the instrument on a MIDI one. The surface lands it there **by the
  load**, with the Wah's rule (ADR-445), and never moves it: undoing the move
  of a device Live has just loaded aborts Live (ADR-437).
- A track that already has one keeps it where it is.
- It is drawn only as these knobs: no cell in the chain, no browser tile.
- The device ships in `Vamp Devices/Clip Envelope`, a copy of the build in the
  `clip-envelope` repo.

## Consequences
- To make room, the two loop-half buttons became one circle split down the
  middle (on audio, +12 over −12 share one too), and Temp left the MIDI clip view (Ben, 2026-12-18). Permute's
  `Temperature`, which re-rolls a MIDI clip's notes, is now set in Live only;
  the Shuffle view's Temp is `Slice Temperature`, another control.
- Nothing on the iPad takes the device off a track. Attack 0 with Release 100
  leaves the sound alone.
- A new build has to be copied over by hand.

## Tags
`clip-view`, `device-load`, `max-for-live`
