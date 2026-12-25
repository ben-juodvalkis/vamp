# ADR-585: A Sidebar Button Slides Out Its Folders

## Status
**Proposed** (2026-12-23), on trial. Amends when a folder button answers in
[ADR-579](579-the-sidebar-is-a-list-the-player-sets-up.md), and when its track
is made in [ADR-577](577-a-tap-on-a-place-loads-its-default-and-opens-it.md).
Taking a track back needs a Live restart; the rest is interface only.

## Context
Ben wanted twice as many choices in the sidebar. Two columns at its width made
thin buttons he called ugly; square ones needed a wider sidebar, which broke the
symmetry of the two sides.

After trying the first version, which only opened the folder, he asked for one
gesture from touch to sound: slide on to another button without lifting, have
the track there from the touch, and have a folder load a patch of its own.

## Decision
- **Holding a folder button, or sliding right from it, brings out the folders
  inside it** as 100-pixel squares beside it, over a shaded screen. They are the
  folders where the button opens. The button lights and they show at the touch:
  a 150 ms wait, there so that a quick tap would not flash them, felt like lag
  (Ben, the same day). Only a sidebar that scrolls still waits.
- **The finger can slide along the sidebar.** The button under it counts as if
  the press had begun there, and its folders come out in place of the last ones.
- **The touch makes the track**: MIDI for a folder button, audio for an audio
  button. A selected MIDI track that can still take a sound is used instead, as
  ADR-577 has it. No track is made ahead among samples or effects, during a
  replace, or on the button already open.
- **Lifting on a folder loads its patch** and opens the browser on that folder,
  even when the patch is further inside it. The
  patch is chosen per folder in Settings → Sidebar, on the button's page, and
  its name is on the square. A folder without one loads the first preset in it: its own
  first by name, else the first in its first folder that has one.
  Lifting on the button is its tap. That loads the button's patch and opens at
  the top of the button's folder, not on the patch's own as in ADR-577: the
  browser opens where the finger pointed. So a second tap there closes it.
- **A touch that ends on no sound takes its track away again**: lifted away
  from everything, cancelled, or slid on to a button of the other kind.
  Live keeps no undo step for a track deleted by Vamp, so the surface deletes
  only a track that touch made, known by the request and not by its number, and
  never one with a clip, a queued take or an instrument.
- **From a closed browser the folders are those with instruments**, whatever the
  browser's switch was left on, because that is what the button's tap loads.
- The phone has no room beside its sidebar and no slide-out. A sidebar long
  enough to scroll does nothing before the finger lifts, and does not slide from
  button to button: that movement scrolls it.

## Consequences
- The sidebar at rest looks as it did.
- The folders are not visible until a button is held.
- A touch on a folder button puts a track in the set for as long as the finger
  is down, even when it ends in nothing.
- Until Live is restarted with this version, a track left behind stays, and the
  next touch uses it.
- A Place not opened lately is read when it is pressed, so its folders can come a
  moment late.

## Tags
`browser`, `gestures`, `presets`, `settings`, `tracks`
