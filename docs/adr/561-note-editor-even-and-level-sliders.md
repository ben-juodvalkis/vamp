# ADR-561: The note editor's Even and Level velocity sliders

## Status
**Accepted** (2026-12-10). Builds on ADR-471 (soloed rows) and ADR-544
(a ridden box shows its amount only while moved). Interface only; no
Live restart.

## Context

The full-screen note editor reshaped velocities one note at a time (a
note dragged up or down) or one pitch at a time (a held note name dragged,
scaling that row). Ben asked for controls over many notes at once: one to
draw every velocity toward the average, one to move them all up or down,
acting on the soloed row if there is one and on the whole clip if not.

## Decision

A column of two boxes down the roll's right edge, level with its lanes:

- **Even**: up draws each velocity toward the shown notes' average (a
  200px sweep puts every note at it); down pushes each away from it (the
  same sweep doubles every note's distance from the average). On a Drum
  Rack's clip the average is each pitch's own (2026-12-11, Ben's call):
  every pad is its own sound, so a kick evens toward the other kicks and
  never toward the hats. Off a Drum Rack it stays one average for all.
- **Level**: up louder, down softer, every note by the same steps (one
  step per 2px), held to 1..127.

Each is spring-loaded: a drag from wherever the finger lands, reshaping
the velocities captured at touch-down, back to the middle on release. The
notes move under the finger (optimistic) and reach Live in one
`clip/notes/modify` on release. They act on the notes the roll shows, as
Quantize does: the soloed rows, or with none the whole clip. The column's
foot says which ("All notes", or the soloed rows' names). The math is
`clipEditor/velocityShape.ts`.

## Consequences

- The roll is 112px narrower on a MIDI clip; audio clips are unchanged.
- A note's velocity is clamped at 1 and 127, so a Level pushed into the
  ceiling flattens the loudest notes; a second drag starts from where the
  first left them.
- No new wire: the existing rich-notes modify carries the result.
