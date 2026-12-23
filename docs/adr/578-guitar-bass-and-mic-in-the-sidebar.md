# ADR-578: Guitar, Bass and Mic in the sidebar

## Status
**Accepted** (2026-12-22). Amended by [ADR-579](579-the-sidebar-is-a-list-the-player-sets-up.md):
an audio button is one the player adds, edits and removes; these three are only
what a Mac set up before it starts with. The input menus need one Live restart; the buttons
themselves work without it. [ADR-581](581-guitar-and-bass-are-one-rack.md) drops the
Bass button from that start: Guitar loads the merged Guitar/Bass rack.
[ADR-586](586-one-audio-button-slides-out-guitar-bass-and-mic.md) makes the three one
button that slides them out, with separate amps again.

## Context
Recording a guitar took + Audio, the input chosen in Live, and the Guitar chip
in the effect palette. A MIDI part had just come down to one tap (ADR-577).

## Decision
- **Three buttons after the Places: Guitar, Bass, Mic.** Each makes an audio
  track, armed as + Audio's is, names it for the button, sets its input and
  loads the amp rack of the same name from the effects folder (`guitar`, `bass`
  in `DEVICE_PRESETS`). Mic loads no device. The rig has a Place named Bass
  too, so these carry an icon and no Place's color.
- **Every tap is a new track, except a second tap on the same button before
  its track has a clip**, which stays on that track: a double tap must not
  leave two.
- **The input is a setting per button** (Settings → Library, `logs/sidebar.json`
  beside the default patches), by the name Live shows. Not set leaves what a
  new audio track gets anyway (`audio.defaultInputChannel`, else Live's own).
  Set after the track's ack, so it lands after that default.
- **Live names its inputs only on an audio track**, so
  `/looping/v3/session/audio_inputs` reads them off the first one that records
  from outside Live, and a set without one offers no names. Nothing is created
  to ask.
- An amp the effects folder does not hold is an error banner; the track is
  there, named and routed, and can be recorded.

## Consequences
- The rail holds twelve slots with seven Places, four to a band, each about a
  quarter shorter than before.
- An input named for an interface that is not plugged in is refused by Live
  (`invalid-routing`) and the track keeps its default input.
- The surface must be restarted once before the menus list anything. Until
  then the buttons work and the inputs read as not set.

## Tags
`browser`, `audio`, `settings`, `surface`, `wire`
