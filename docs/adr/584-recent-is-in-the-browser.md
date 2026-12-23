# ADR-584: Recent Is in the Browser

## Status
**Accepted** (2026-12-22). Amends [ADR-579](579-the-sidebar-is-a-list-the-player-sets-up.md)
and [ADR-580](580-the-sidebar-is-set-up-in-settings.md), whose sidebar held
Recent. Interface only; no Live restart.

## Context
Recent stood fixed under Record, a square the player had not chosen among the
ones they had. Ben: take it off the sidebar and put it inside the browser.

## Decision
- **The sidebar holds Record and the player's buttons.**
- **Recent is a button at the left of the open browser's bar**, whichever folder
  is open. It shows the list, with the folder it was opened from beside it; a tap
  on either goes back there, loading nothing.
- It is absent until something has been loaded, and while a button's patch is
  being picked. A phone shows its icon alone.

## Consequences
- Recent is two taps from a closed browser, and the first opens a folder button,
  which loads its patch if it has one (ADR-577).
- A sidebar with no folder button has no way to Recent.

## Tags
`browser`, `navigation`, `presets`
