# ADR-574: The chain strip over the effect rows

## Status
**Accepted** (2026-12-20). Supersedes ADR-570 (the strip of extras) and
amends ADR-569: the + is the strip's empty space, not the section's
corner. Interface only; no Live restart.

## Context
ADR-570's strip listed only the effects the rows had no place for, and it
came and went with them. Ben wanted it always there, showing the whole
chain, so the order of the chain is on screen and can be changed without
leaving the rows: tap a device to open its view, drag to rearrange. The +
that opened the palette sat alone in the top-right corner; he asked for it
to live in the strip instead, a tap in the strip's empty space opening the
palette.

## Decision
- **Always there.** A 32px strip stands over the rows on every track, a
  chip per device on the chain in Live's order: the instrument, MIDI and
  audio effects, racks, plug-ins and Max devices, Permute and MidiWheels
  included. Hidden devices (`hiddenDevices`) and devices inside a rack are
  not listed. Two of a kind are numbered. Under a latched pad it is the
  pad's chain, the pad's name chip at its right end.
- **A tap opens the device's view**: an effect's through `openEffectView`,
  the track's instrument its instrument view (a pad's instrument is the
  Drum Rack view already up, so a tap there does nothing). The chip whose
  view is up is a solid block; one switched off is grey; one on its way
  into Live is dashed and takes no touch. Under a held strip a tap opens
  nothing, as in the chain.
- **A drag along the strip moves the device.** The chip rides the finger,
  the others slide to make room, and a drop moves it in Live through the
  chain overview's queue (`ChainReorder`, `moveDevice`): the new order is
  held on screen until Live reports it, or falls back after 2 s. The
  instrument does not move and nothing crosses it (`clampChainIndex`), so
  MIDI effects stay before it and audio effects after.
- **The + is the strip's empty space.** From the last chip's end to the
  section's right edge is one touch target, a + drawn at its left. It is
  the palette's own button (`ChainPalette`'s `corner` mode with
  `cornerLeft`), so it keeps that gesture: a tap latches the palette open,
  a press can slide onto a chip and load it.

## Consequences
- The rows lose 37px of height on every track, not only on one with extras.
- A long chain shares the width: with twelve devices the names shorten to a
  few letters. If that is too tight on the rig, the strip could scroll, or
  draw effects by their mark alone.
- The + always has at least 44px, so it never disappears behind the chips.

## Tags
`fx`, `effects`, `layout`, `navigation`, `reorder`
