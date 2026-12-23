# ADR-563: The FX section is two fixed rows

## Status
**Proposed** (branch `bj/effect-rows`, for Ben to try on the rig). Would
supersede ADR-485's "the FX section is the chain" as the section's default
face; the chain and its palette (ADR-523, ADR-548) stay, one tap away.
Amended by ADR-569: a + in the corner opens the palette over the rows,
and ADR-576: the chain strip over them lists every device (ADR-570 before it).
ADR-581 made Guitar and Bass one place, two units wide. Since 2026-12-22
(Ben) an audio track leads with Pedal, then Guitar/Bass, one unit each;
Saturator has Pedal's old place on every track, and Roar comes before Drum.
ADR-586 parted the amps again: that one place shows whichever is loaded.

## Context
The chain (ADR-485) looks right but costs too much to play: an effect is a
chip in the palette and then a cell somewhere in the chain, so reaching
for one is two places, a scan, and a finger that travels. Cells sit in
the order they were added, so nothing has a place the hand learns. The
old FX grid (ADR-438) had fixed places but small ghost tiles.

## Decision
The FX section opens on two rows of effects in fixed places, filling the
top third: Ben's layout from the Effect rows planner (2026-12-11).

- 11 units across, each effect one or two units wide; **Utility** is one
  of them, at the bottom row's right end (a column of its own, both rows
  tall, in the first pass; the top row's end in the second; 12 units
  until the third, the same day).
- The top row's first two places follow the track: **Guitar, Bass** on an
  audio track, **Random, Arp** on a MIDI track.
- Top: Glue, Multiband, EQ (2), Filter (2), Pedal, Drum, Roar.
  Bottom: Trem (2), Chorus, Stutter, Pitch Hack, Pitch Shift, Echo (2),
  Reverb (2), Utility. Blur, Glitch and Grain are the chain's only. Both
  rows full.
- **A place's width picks its face**: two units wide draws the device's
  control (an XY where it has one); one unit wide draws a slider, and an
  XY there is its Y alone (`deviceControls.ySlider`), the X left where it
  is. Arp keeps Gate, Drum and Chorus their Dry/Wet, Roar its Amount;
  the device views of Chorus (Rate), Grain (Pitch) and Roar (Tone) draw
  the X as a slider, and Arp's and Drum's already
  drew theirs (Rate, Transients) as knobs.
- Each place is drawn in its family's ink, the palette chips' (dynamics
  gold, tone azure, …), not the track's (ADR-544 keeps the track's ink
  everywhere else), and names itself inside its control, at the foot.
- Each place is a chain cell's face (the device's tile from
  `deviceControls`). A quiet effect is a ghost, and the first drag on its
  control loads it (ADR-167). The name takes no touch: Device On is the
  device view's power button (ADR-564).
- **One of each type per track.** Each place shows the first device of
  its type (`getFxGridSlot`). A second copy, a rack, a plug-in, reordering
  and anything outside the rows belong to the chain. The rows have no
  way to the chain for now: their **Chain** button (over the top of
  Utility's place) is hidden, Ben's call the same day, because it read as
  part of Utility. `EffectRows` still draws it when handed `onShowChain`,
  and the chain's **Rows** button comes back.
- A held or latched drum pad scopes the rows as it scopes the chain
  (`fxScope`): frame and chip in the pad's ink, and loads land on the pad.
- The table is `device-panel/effectRowsLayout.ts`; the component is
  `device-panel/EffectRows.svelte`, mounted by `layout/DevicesPanelV6`.
  The phone keeps the chain (`PhoneTrackTab`): eleven units need the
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
