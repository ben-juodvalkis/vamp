# ADR-564: A device view's corner: power and move arrows

## Status
**Proposed** (branch `bj/effect-rows`, with ADR-563).

## Context
With the FX section on fixed rows (ADR-563), a device's place says nothing
about its order in the chain, and the rows' name bar, which was the
device's on/off, became plain text inside the control. Moving a device
meant opening the chain and dragging a cell; switching it off meant
finding its cell's header.

## Decision
Every device view (`centralDisplayStore` type `device`) draws, in its
top-left corner over the view, as the full-screen icon sits top-right:

- **Power**: Device On (parameter 0), lit with on's block while on.
- **◀ ▶**: a tap moves the device one place along its chain; a hold past
  300 ms moves it all the way to that end, firing while the finger is
  still down. It moves only among the devices it may stand beside: a MIDI
  effect among the MIDI effects, an audio effect among the audio effects,
  never across the instrument; hidden devices are stepped over. An arrow
  with nowhere to go is dim. Moves go through `device/move`
  (`deviceMoveService.moveDevice`), Live's own index, as the chain's drag.

The rule is `central/deviceMove.ts` (`moveZone`, `moveTarget`), the bar
`central/DeviceCornerBar.svelte`, mounted by `CentralDisplay`. It is drawn
only for a device on the track's own chain (`devicesByPath`): a device
inside a rack's chain or on a drum pad draws no bar yet.

## Consequences
- A device's order and its on/off are a tap away from its view, without
  the chain.
- The bar lies over the view's top-left corner: a view with its first
  section's name there has that name partly covered (the Glue view's
  Filter), until the views leave the corner clear.
- No new wire: both writes are existing addresses.

## Tags
`fx`, `central-view`, `chain`, `device-order`
