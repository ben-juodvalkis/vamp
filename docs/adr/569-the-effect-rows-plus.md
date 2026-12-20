# ADR-569: A + on the effect rows opens the palette

## Status
**Accepted** (2026-12-18). Amends ADR-563: the rows have a way to the
effects with no place on them. Interface only; no Live restart.
Amended by ADR-576: the + is the chain strip's empty space, not the corner.

## Context
The fixed rows (ADR-563) are what Ben wants to play, but they hold 20 or so
effects and the rest (Phaser, Gate, Redux, Wah, Comb, Grain, …) had no way
in: the Chain button was hidden. He asked for a small + in the section's
top-right corner that brings the palette's four rows of chips up for long
enough to add one.

## Decision
- A bare + sits over the rows' top-right corner (over Roar's), in a 40px
  touch box. It opens the palette's four rows of chips (`ChainPalette`, its
  `corner` mode) over the whole section; the rows stay mounted under it.
- **A pick closes it**, unlike the chain's latched bar, which stays open:
  the rows are the section's face and the palette a visit.
- The rest is the palette's own gesture (ADR-549): it opens at
  finger-down, a slide from the + onto a chip loads it on release, a hold
  let go off the chips closes it, and the X under the finger or a touch
  outside closes it, the outside touch still doing its own job.
- A chip loads as it did on the chain: onto the selected track, a held
  strip's, or the scoped pad's chain, its view opening once it lands.
- The scoped pad's name chip moves left of the +.

## Consequences
- The palette holds every effect, the rows' own included; a second of a
  type the rows place is added to the chain, and the place keeps showing
  the first.
- An effect with no place is reached again by its chip in the strip of
  extras (ADR-570).
- `npm run multitouch` covers the +; the palette's resting-bar scenarios
  run on the phone's Track tab, the chain's only home now.

## Tags
`fx`, `effects`, `palette`, `layout`
