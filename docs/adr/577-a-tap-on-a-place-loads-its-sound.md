# ADR-577: A tap on a Place loads its sound, a hold opens it

## Status
**Accepted** (2026-12-22). Amends ADR-391: with the browser closed, a tap
on a Place's rail button no longer opens it when the Place has a sound to
load. Interface only; no Live restart.

## Context
Laying down a new part took a tap on a Place, a walk down its folders and a
tap on a preset, every time, and Ben found it was breaking the flow of
playing live. Playing wants few choices, made fast; working in the studio
wants all of them. A Live mode beside a Studio mode was considered and turned
down: a mode is one more thing to be in the wrong one of. Vamp chooses first
instead, and the player changes the choice afterwards.

## Decision
- **Tap a Place, browser closed: its sound loads and the browser stays
  shut.** On a new track, unless the *selected* track has no clip; then on
  that one. The load selects the track, so it is armed as after any pick.
  The button wears the sound's name while it loads and 750 ms after.
- **Tap again before recording: the next sound in the list**, on the same
  track, round to the first. Once the track has a clip, or a take waiting for
  its bar, a tap starts a new track at the top of the list.
- **Only the selected track is reused**, never another empty one. The browser
  shows where a pick will land; a tap shows nothing, so it must not touch a
  track the player is not on. It follows that tapping a *different* Place
  before recording replaces the sound on the same track.
- **Hold a Place (`HOLD_MS`): the browser opens**, where a tap used to open
  it. The fill that rises on a folder tile rises on the button.
- **The list is what the player stars.** Holding an instrument or kit tile in
  a Place stars it, or takes the star off; the tile shows the star, and its
  number when the Place has more than one. With none starred, the list is the
  last sound loaded from that Place.
- **With nothing to load the button opens the browser**, at finger-down as
  before: a Place never used, or one whose only sound is on the track already.
  So does any Place while the browser is open. Recent always opens.
- **Stars are the Mac's** (`logs/quick-sounds.json`, `/api/quick-sounds`), so
  every device has the same ones. A sound whose file is missing is skipped
  and keeps its star. The last sound loaded comes from Recent, which each
  device keeps for itself.
- Taps made while a sound loads are counted, and one load follows for where
  they ended up.

## Consequences
- A part is one tap and the pedal. The choice is as good as the stars are:
  the first set with this needs a few minutes of holding tiles.
- The browser opens 0.5 s later than it did for a Place with a sound, and a
  quick sound loads at finger-up rather than finger-down, because the press
  has to be told from a hold.
- Readying several empty tracks ahead of time still takes the browser or
  + MIDI: Place taps in a row land on one track until it has a clip.
- An instrument already on the selected clip-less track is replaced by a tap.
- Starring in a different order means taking stars off and putting them back.

## Tags
`browser`, `gestures`, `presets`, `workflow`
