# ADR-570: an octave switch per Shuffle step

## Status
**Accepted** (2026-12-18). Extends ADR-567.

## Context
Ben asked for a row of switches under the Shuffle grid, octave up per step.

## Decision
- **`Slice Octave 1 … 16`** (0/1, default 0) are Permute's parameters 58-73.
- **The octave belongs to the step**, not to the slice it plays, so it stays
  put when the grid, Dice or Temperature changes the slice.
- **It is the pitch lane's octave:** notes, the drum rack's or Simpler's
  shift, or an audio clip's transpose, switched at the same moment (a 1/32
  early).
- **The two rows add up** (Ben, the same day): a pitch step and an octave step
  at once are two octaves. `sequencer_pitch.py` sums what the lanes ask for
  and is the only thing that shifts; `sequencer_mute.py` is the same for
  silence.
- A step that is off plays no octave.
- The row is the Permute view's own step row: tap to toggle, drag to paint.
- Reset clears it. Dice leaves it.

## Consequences
- Like a pitch step, each change of octave writes to Live and leaves undo
  steps.
