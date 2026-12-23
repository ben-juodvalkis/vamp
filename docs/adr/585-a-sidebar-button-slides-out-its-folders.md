# ADR-585: A Sidebar Button Slides Out Its Folders

## Status
**Proposed** (2026-12-23), on trial. Amends when a folder button answers in
[ADR-579](579-the-sidebar-is-a-list-the-player-sets-up.md). Interface only; no
Live restart.

## Context
Ben wanted twice as many choices in the sidebar. Two columns at its width made
thin buttons he called ugly; square ones needed a wider sidebar, which broke the
symmetry of the two sides.

## Decision
- **Holding a folder button, or sliding right from it, brings out the folders
  inside it** as 100-pixel squares beside it, over a shaded screen. They are the
  folders where the button opens, so there is nothing to set up.
- **Lifting on a square opens the browser in that folder**, as if walked to: a
  track is prepared and the button's patch is not loaded. Lifting on the button is
  its tap, unchanged (ADR-577). Lifting anywhere else does nothing.
- They show after 150 ms, or at once when the finger moves toward them, so a
  quick tap never flashes them.
- **A folder button therefore answers when the finger lifts.** Audio buttons still
  answer at touch-down, and so does every button on the phone, which has no room
  beside its sidebar and no slide-out.

## Consequences
- The sidebar at rest looks as it did.
- A folder button's patch loads a finger's lift later than before.
- The folders are not visible until a button is held.
- A Place not opened lately is read when it is pressed, so its folders can come a
  moment late.

## Tags
`browser`, `gestures`, `presets`
