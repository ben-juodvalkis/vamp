# ADR-567: Permute shuffles the playing clip

## Status
**Accepted** (2026-12-18). Extends ADR-429 (the surface is Permute's engine)
and ADR-443 (sixteen steps).

## Context
Ben asked for what Buffer Shuffler does, on the clip itself: a grid that
re-orders a clip's slices, for MIDI and audio, locked to Live's clock.

Live's API moves a playing clip with `Clip.scrub(position)`, which waits for
the next line of the global launch quantization and reads that quantization at
the call. Measured with `owner/probes/clip_jump_dense_run.js` (100 BPM, Live
13 beta, a jump on every step, recorded to the Arrangement):

| Clip | 1/8 | 1/16 | 1/32 |
|---|---|---|---|
| MIDI | 8 of 8 | 16 of 16 | 32 of 32 |
| Audio from disk | 16 of 16 | none | none |
| Audio, `ram_mode` on | not run | 16 of 16 | 32 of 32 |

Every landing was within 0.1 ms of the grid. A clip holds one pending jump; an
audio clip streaming from disk needs ~205 ms of notice, so at 1/16 each call
replaced the one still waiting.

## Decision
- **A third lane on Permute.** `Slice 1 … 16` (1..16, default its own number),
  `Slice Length` (8), `Slice Rate` (1/8), parameter orders 39-56, appended so
  no earlier index moved. They have no control on the device's face. The
  pattern saves with the set and can be automated.
- **The surface makes the jumps** (`sequencer_slices.py`): 75 ms before a
  step's line it sets the launch quantization to the step's grid, scrubs,
  releases, and puts the quantization back, in one call. A step that plays
  straight on from the last needs no jump. `SessionComponent` does not tell
  the UI about the borrowed value.
- **Slices count from where the clip would be** when the pattern's cycle
  began, so a short pattern shuffles each stretch of a long clip in turn and
  untouched steps are always the clip as it is.
- **The clip's position is read before each jump**, so a missed jump is put
  right on the next step.
- **RAM is turned on** for an audio clip the first time it is shuffled, and
  left on.
- **Its own central view, Shuffle**: from the Permute view's Shuffle button or
  a second tap on the strip's Permute section. Steps run left to right, slices
  bottom to top; a drag draws the order. Dice, Reset.

## Consequences
- The clip is never edited. Clearing the grid, or deleting the device, sends
  it back to its place in the bar.
- A clip that does not loop, an unwarped audio clip and a clip being recorded
  are left alone. So is a Permute inside a drum pad.
- A clip's very first step plays as it is: the jump needs notice.
- The pattern follows the song position, not the clip's start, as the mute and
  pitch lanes do.
- Live's own quantization reads the step's grid for the length of the call.
