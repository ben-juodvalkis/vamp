# ADR-560: The Channel EQ's curve is played, not only looked at

## Status
**Accepted** (2026-12-02). An exception to ADR-510's addendum ("a central
view does not repeat its chain cell's pad"). Interface only; no Live
restart.

## Context

The Channel EQ's view drew its response curve as a picture that took no
touch: the gesture was the chain cell's tone pad. Ben asked for the view
to be draggable like the chain cell, as EQ Eight's already is.

## Decision

A press on the curve grabs the nearest of its L, M and H marks and puts it
under the finger: the low and high shelves move up and down for their gain,
the mid bell up and down for its gain and across for its frequency
(Live's 120 Hz - 7.5 kHz). The marks write the same four parameters the
chain cell does (2 Low, 3 Mid, 4 Mid Freq, 5 High).

## Consequences

- Both EQs' views are played the same way, by their curve's dots.
- The chain cell and the view move the same parameters; the rule ADR-510
  set stands for every other view.
