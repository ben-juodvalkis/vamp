# ADR-569: a Shuffle step can be off

## Status
**Accepted** (2026-12-18). Extends ADR-567.

## Context
Ben asked for a tap on a lit block in the Shuffle grid to turn its step off,
muting it.

## Decision
- **A tap on the lit cell empties its column, and an empty column is silent.**
  Any cell in it turns the step on again. It acts when the finger lifts, so a
  drag can still start on a lit cell.
- **Off is the value 0** of the step's `Slice` parameter (now 0..16). The
  slice it played is not remembered.
- **The silence is the mute lane's:** notes muted, or an audio clip's gain at
  0, and the gate. Both lanes ask one question (`_silent`), so a mute step
  and a rest that overlap do not undo each other.
- **The clip is not moved for a rest.** It plays on unheard and jumps at the
  next step that is on.
- Temperature and Dice leave rests alone. Reset turns every step on.
- Soloing a track overrides its mute steps, not its rests: a rest is part of
  the pattern being listened to.

## Consequences
- Like a mute step, each rest writes to the clip, which leaves undo steps.
