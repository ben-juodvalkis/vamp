# ADR-563: The FX section is two fixed rows

## Status
**Proposed** (branch `bj/effect-rows`, for Ben to try on the rig). Would
supersede ADR-485's "the FX section is the chain" as the section's default
face; the chain and its palette (ADR-523, ADR-548) stay, one tap away.

## Context
The chain (ADR-485) looks right but costs too much to play: an effect is a
chip in the palette and then a cell somewhere in the chain, so reaching
for one is two places, a scan, and a finger that travels. Cells sit in
the order they were added, so nothing has a place the hand learns. The
old FX grid (ADR-438) had fixed places but small ghost tiles.

## Decision
The FX section opens on two rows of effects in fixed places, filling the
top third: Ben's layout from the Effect rows planner (2026-12-11).

- 14 units across, each effect one or two units wide, and **Utility**
  in a column of its own on the right, both rows tall.
- The top row's first two places follow the track: **Guitar, Bass** on an
  audio track, **Random, Arp** on a MIDI track.
- Top: Multiband, Glue, EQ (2), Filter (2), Drum, Pedal, Roar (2),
  Trem (2). Bottom: Chorus, Blur, Glitch, Stutter, Pitch Hack (2),
  Pitch Shift, Grain (2), Echo (2), Reverb (2). One unit is left empty
  at the end of the bottom row.
- Each place is a chain cell's face (the device's tile from
  `deviceControls`) over a name bar. A quiet effect is a ghost, and the
  first drag on its control loads it (ADR-167). A tap on the name bar
  turns a loaded effect on or off (as a chain cell's header does) and
  loads a ghost at its rest values.
- **One of each type per track.** Each place shows the first device of
  its type (`getFxGridSlot`). A second copy, a rack, a plug-in, reordering
  and anything outside the rows belong to the chain. **Chain**, a short
  button at the top of Utility's column, shows the chain; **Rows**, at
  the chain's bottom right, comes back.
- A held or latched drum pad scopes the rows as it scopes the chain
  (`fxScope`): frame and chip in the pad's ink, and loads land on the pad.
- The table is `device-panel/effectRowsLayout.ts`; the component is
  `device-panel/EffectRows.svelte`, mounted by `layout/DevicesPanelV6`.
  The phone keeps the chain (`PhoneTrackTab`): fifteen columns need the
  iPad's width.

## Consequences
- Every effect has a place, so a reach is one move, and nothing has to be
  added before it can be played.
- The rows show no chain order. Effects load where the slot table puts
  them (`fxGridStore.loadDevice`), so the order in Live is the load
  order. The chain still shows it.
- The palette, rack unfolding and drag-reorder are only on the chain
  side.
- `npm run multitouch`'s palette scenarios tap Chain first.

## Tags
`fx`, `effects`, `layout`, `chain`, `ghost-tiles`
