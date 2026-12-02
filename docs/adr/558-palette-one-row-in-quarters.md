# ADR-558: The palette is one row, a quarter of the section

## Status
**Accepted** (2026-12-02). Interface only; no Live restart.

Amends [ADR-548](548-the-palette-opens-from-its-plus.md)'s sixths and the two rows at
rest (2026-11-20).

## Context

Ben wanted the effect chips to read as one strip, larger, with nothing
else of the palette showing until he asks for it. A five-row plan was
tried in a planner and dropped for the shipped layout as it is.

## Decision

- The chain section divides in quarters, not sixths. The palette bar is
  the first quarter at rest, always one row of chips, whatever the
  chain's row count; the chain takes the other three.
- Open, the bar's four rows cover the whole section, over the chain
  (ADR-549 unchanged otherwise).
- Utility moves up to share the last column's first row with the chevron:
  Utility a little narrower, the chevron about a third of the column.
  Shifter and Limiter move up a row under them.

## Consequences

- The bar no longer lines up with the rail's Record tile and its
  neighbor (ADR-548's reason for sixths).
- An open bar hides the chain entirely; its catch covers the chain's
  three quarters.
- The phone layout keeps its own fixed rows.
