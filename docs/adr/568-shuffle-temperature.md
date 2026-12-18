# ADR-568: Shuffle Temperature

## Status
**Accepted** (2026-12-18). Extends ADR-567.

## Context
Ben asked for a Temperature on the Shuffle grid that deviates intelligently
from what is drawn and returns to it at 0.

## Decision
- **`Slice Temperature`** (0..1, default 0) is Permute's parameter 57,
  separate from `Temperature`, which re-rolls a MIDI clip's notes.
- **The drawn pattern is never written.** The surface plays a variation of it,
  so 0 is the drawn pattern from the next step on, and editing the grid while
  it is hot edits what the variations start from.
- **A new variation each pass of the pattern.** Every step draws a number at
  the start of the pass and deviates while Temperature is above it. Turning
  the knob up adds deviations to the ones heard; turning it down removes them.
- **Which steps:** the first step holds longest, then steps on the beat. Steps
  between beats go first, and the last quarter of the pass sooner than the
  rest, where a fill belongs.
- **What they play:** the previous slice again, a neighbour's slice, or the
  slice at the same place in another beat. Above halfway any slice may come.
- **The grid keeps showing what is drawn.** The bright cell in the playing
  column is the slice that sounds: `permute/step` carries it.
- Reset clears the grid and sets Temperature to 0.

## Consequences
- An undrawn grid with Temperature up varies the clip as it is.
- While the lane holds a clip away from its place, `Temperature` counts the
  clip's passes from the song position, not `loop_jump`.
