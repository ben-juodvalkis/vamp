# ADR-555: A second device-band tap takes the instrument view to full screen

## Status
**Accepted** (2026-11-30). Interface only; no Live restart. Extends
ADR-528's second Clip tap to the strip's device band.

## Context

A second Clip tap on the selected track's strip takes the Clip view to
full screen (ADR-528). The device band beside it opens the track's
instrument view, but a second tap only set the same view again, so the
instrument's full-screen board (ADR-512, ADR-515) was reachable only by
the corner icon.

## Decision

- **A device-band tap on the selected track whose instrument view is
  already up toggles full screen** (`TrackStrip.selectThenDevice`): the
  same rule as the Clip section, read before the select.
- Only an instrument view with a full-screen board expands
  (`hasFullScreenBoard`); on any other the tap does what it did.
- Device views (a chain head with no instrument) are unchanged.

## Consequences

- One finger reaches the instrument's board from the strip: tap once
  for the view, again for full screen, again to come back.

## Tags
`central-view`, `gesture`, `track-strip`
