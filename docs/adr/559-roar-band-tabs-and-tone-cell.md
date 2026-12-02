# ADR-559: Roar's band: type tabs, pads, and a Tone × Amount cell

## Status
**Accepted** (2026-12-02). Amends ADR-515's band and chain cell; its board
is unchanged. Interface only; no Live restart.

## Context

Ben wanted Roar's band (the small central view) refined. The band's stage
picked its shaper and filter types from lists that open over the view,
the routing took a section he does not reach for mid-set, and the chain
cell's XY moved Drive and Dry/Wet, so neither was on the band.

## Decision

- **The chain cell's XY is the Input's Tone across** (`Tone Amt`, its zero
  in the middle) **and Stage 1's shaper Amount up** (`Shaper 1 Amt`); a
  move turns the shaper on when it is off. A preset's tile reads
  `Input_ToneAmount` (-1..1, mapped to 0..1) and `Stage1_Shaper_Amount`.
- **The band**, left to right: Input (Drive, Tone frequency) · Stage 1 ·
  Feedback · Global (Comp, Output, Dry/Wet). The routing leaves the band
  for the board.
- **Stage 1's types are scrub tabs**, every type at once: the shaper's
  twelve four by three over Bias and Level, the filter's nine three by
  three over a pad of Freq across and Res up, with the filter's Pre switch
  and its Peak or Morph knob beside the pad. A pick turns its half on, as
  a touch on the pad does; a half that is off dims, and the board keeps
  the On switches.
- **Feedback is a pad**: its time across, in whatever its mode sets
  (milliseconds, a division, a note), its amount up.

## Consequences

- Drive and Dry/Wet are knobs now, set and left; the cell plays the tone
  and the dirt.
- The cell's picture is still the Saturator's clipped sine, which clips
  harder as its X rises; X is Tone now, not Drive.
- Turning a shaper or filter off, and the routing, are full-screen only.
