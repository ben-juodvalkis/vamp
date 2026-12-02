# ADR-556: The clip view opens when a recording ends

## Status
**Accepted** (2026-12-01)

## Context

Recording a clip left the central view wherever it was, usually the
instrument or an effect, so looking at the new take took a tap on the
strip's Clip band. The owner wants the clip view after a recording, but
not while it runs: the view in front of the player during the take stays.

## Decision

`clipDisplayCoordinator` watches the selected track's clip status
(`playingClipsStore.liveStatus`, the 30 Hz playhead channel, which flips
promptly). When it leaves recording (2 → playing or stopped) on the same
track, the coordinator focuses the take in Live (`/looping/v3/clip/focus`,
since the clip view shows Live's focused clip) and switches the central
view to the clip view on it.

- Only the selected track: a take ending on another track does not move
  the view.
- The start of a recording changes nothing.
- A selection change between the start and the end of a take does not
  count as an ending.

The coordinator's existing focus watcher now reads the central view
untracked. Tracked, any switch to the clip view re-ran it into itself
(`effect_update_depth_exceeded`); the new switch hit that first.

## Consequences

- After every take on the selected track the view is the clip view, even
  if the player had opened another view during the take.
- No surface change; no Live restart needed.

## Tags
`central-view`, `clip-view`, `recording`, `interface`
