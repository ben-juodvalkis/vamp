# ADR-571: The views of effects with no place carry their main control

## Status
**Accepted** (2026-12-18). Amends ADR-479 and ADR-563. Interface only; no
Live restart.

## Context
On 2026-11-06 the views stopped drawing the control their chain cell
carried, since the chain stood right above them. The effect rows (ADR-563)
took the chain's place on the iPad, and an effect with no place on them is
reached by its view alone (ADR-570). For seven, the main control was then
nowhere on the iPad: the Saturator's Drive, the Phaser's LFO rate and
Feedback, Redux's Sample Rate and Post-Filter, the Comb's Tune and
Feedback / Mix, GlitchLoop's Mix, Grain Delay's Feedback, and the Auto
Pan-Tremolo's rate and depth.

## Decision
- An effect's view carries its main control, whether or not a chain cell
  shows it too (the phone's Track tab still does).
- It is the device's `deviceControls` control (`ControlTile`), so Drive
  moves Output and Mix with it, as it always has. GlitchLoop's Mix and
  Grain's Feedback are plain sliders, like the others on those faces.
- It leads its face. In the Phaser and the Auto Pan-Tremolo it stands
  second, after the modes, where its name is clear of the corner's arrows
  (ADR-564). GlitchLoop's Mix is at the right edge, as every view's mix;
  Grain's Feedback is beside its delay time.

## Consequences
- The columns of those faces are narrower.
- Views of effects that have a place on the rows are unchanged.

## Tags
`fx`, `effects`, `central-view`, `layout`
