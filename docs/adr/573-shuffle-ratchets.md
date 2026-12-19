# ADR-573: a ratchet per Shuffle step

## Status
**Accepted** (2026-12-19), for testing on the rig. Extends ADR-567.

## Context
Ben asked for ratcheting on the Shuffle grid: a row above it, dragged up for
finer repeats and down for fewer or off.

## Decision
- **`Slice Ratchet 1 … 16`** (1..4, default 1) are Permute's parameters
  74-89, appended so no earlier index moved. 1 is once: no ratchet.
- **A repeat is a jump back to the start of the step's slice**, made as every
  other shuffle jump is (`Clip.scrub` on the borrowed launch quantization),
  on the step's lines divided by the count. It plays the slice the step plays
  that pass, Temperature's variation included.
- **Only lines Live has.** A repeat lands on a launch-quantization line:
  1/32 is the finest, with the 1/16 and 1/8 triplets between. A count with no
  line plays the most repeats that have one: a 1/8 step plays 2, 3 or 4; a
  1/16 step 2 at most. The view stops a drag at 2 on a 1/16 rate.
- **The lane's lead is set by the finest grid in use**, at most 0.6 of it, so
  no jump is asked for while the one before it waits: a clip holds one.
- **The ratchet belongs to the step**, like its octave. A step that is off
  makes no repeats; an octave holds through them. Reset sets every step to 1;
  Dice leaves them.
- **The row sits above the grid** in the octave row's look, one cell a step: off a bare well, a ratchet a solid block split into its
  hits. A finger moves its column's count one per 22 px up or down.

## Consequences
- Measured only to a 1/32 at 100 BPM (ADR-567). The triplet lines and short
  leads at fast tempos (about 30 ms at 1/32 and 150 BPM) are untried on the
  rig: a late jump lands a line late and the next repeat puts it right.
- The jumps leave no undo step, unlike rests and octaves.
