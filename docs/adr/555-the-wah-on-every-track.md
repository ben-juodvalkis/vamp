# ADR-555: The expression pedal drives the wah on every track

## Status
**Accepted** (2026-12-01). Supersedes [ADR-445](445-expression-pedal-rack-on-midi-tracks.md)'s MIDI-track target.

## Context

Since ADR-445 the expression pedal picked its device by track kind: the Wah
on an audio track, and on a MIDI track the Expression Pedal rack, replaced
on 2026-09-25 by MidiWheels' mod wheel. A wah reached a synth only through
the Pedal view's Wah button. The owner didn't like how the pedal loaded and
drove MidiWheels on a MIDI track and asked for the wah rack on every track.

## Decision

`WahPedalComponent` has one target, the Wah (`devices.wah`), on every track.
It no longer reads `has_midi_input`, and it never finds, loads or sweeps
MidiWheels. The toe switch loads the wah or steps its Macro 2; the sweep
writes its Macro 1; a full heel-to-toe rock on a track without one loads it.
The load is the one the audio track already used (`at_head=True`, ADR-437):
before the first audio effect, which on a MIDI track means right after the
instrument. The wires (`/looping/v3/wah/engage`, `/looping/v3/wah/freq`) are
unchanged.

MidiWheels belongs to the on-screen wheels alone. Its `sweepLoadMargin`
config key, which only the pedal read, is gone.

## Consequences

- The pedal on a synth track is a wah on the synth's audio, not a mod wheel.
  Playing a mod wheel with a foot is no longer possible.
- A MidiWheels already on a MIDI track is left alone. A toe press there
  loads a wah beside it.
- The Pedal view's Wah button stays: it loads and removes a wah on any
  track, as before.
- Surface change: takes effect after a full Live restart.

## Tags
`expression-pedal`, `wah`, `midi-wheels`, `surface`
