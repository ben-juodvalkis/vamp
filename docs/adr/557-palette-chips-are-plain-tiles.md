# ADR-557: Palette chips are plain tiles

## Status
**Accepted** (2026-12-02). Interface only; no Live restart.

Supersedes [ADR-547](547-palette-chips-wear-family-wash.md).

## Context

Ben asked what a designer would make of the screen's sections, then whether
the browser rail's category tiles and the palette's chips should share one
look. Sixteen tinted chips were the busiest area on screen and sat beside a
rail of plain grey tiles. Two mocks went in front of him: the family colour
as a stripe on each chip's leading edge, the rail's idiom, which he rejected
(bright vertical lines, and the chips are laid out across, not down); and
the bar over each family kept with the wash gone or cut to a third. He
picked no wash.

## Decision

- A palette chip is a plain tile, the browser rail's material: the `--card`
  fill with no wash and its name in the muted ink at medium weight (the
  foreground ink, tried first, made the bar's names as bright as the names
  of the devices on the chain under it).
- The family colour stays where ADR-548 and ADR-547 already drew it without
  a fill: the bar across the top of each family's first row, and the icon.
- A press still deepens to the family's wash, so the chip under the finger
  answers in its colour.

## Consequences

- The palette and the rail read as one kit of buttons, and the palette no
  longer competes with the chain's cells under it.
- With the bar open, a chip in the lower rows is tied to its family by its
  column and its icon's colour alone.
- In a section's panel (2026-12-02) a chip is the panel's own grey, set off
  by its hairlines; a chain cell under it is a well.
