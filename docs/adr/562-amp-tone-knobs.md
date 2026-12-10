# ADR-562: Bass, Mid and Treble on the amp views

## Status
**Accepted** (2026-12-10). Builds on ADR-510 (the face grid) and ADR-509
(knobs). Interface only; no Live restart.

## Context

Ben added a tone stack to both amp racks in his set: the Bass Amp's
macros 2-4 (toneBass, toneMid, toneTreble) and the Guitar's macros 6-8
(Bass, Mid, Treble), each 0..127 resting at 63.5 (device_dump on the rig,
2026-12-10). The Bass Amp and Guitar views showed none of them.

## Decision

Each view gains a Tone section on its right: three large knobs, Bass, Mid,
Treble, centered on 63.5 so a cut reads left and a boost right. The Guitar
face is Amp 1 · Reverb 2 · Tremolo 2 · Tone 3 columns; the Bass Amp's is
Mix 1 · Tone 3. The macro indices are `AMP_TONE` in `deviceControls.ts`.

## Consequences

The `.adg` files on the effects shelf (`Sidebar New/Audio-Midi
Effects/Guitar/`) were saved before the tone macros: a rack loaded fresh
from the browser has none, and these knobs then move unmapped macros
(silent, harmless) until the racks are re-saved from the set.
