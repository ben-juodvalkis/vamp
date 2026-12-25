# ADR-577: A tap on a Place loads its default patch and opens the browser on it

## Status
**Accepted** (2026-12-22). Amends ADR-391: a tap on a Place's rail button
still opens the browser, and now loads a patch as it does. Interface only; no
Live restart. Amended by [ADR-579](579-the-sidebar-is-a-list-the-player-sets-up.md):
a default belongs to a sidebar button, and is chosen in Settings → Sidebar ([ADR-580](580-the-sidebar-is-set-up-in-settings.md)).
On trial, [ADR-585](585-a-sidebar-button-slides-out-its-folders.md) makes the track at the touch, before the tap loads,
and opens the browser at the top of the button's folder, not on the patch's own.

## Context
Laying down a new part took a tap on a Place, a walk down its folders and a
tap on a patch, every time, and Ben found it was breaking the flow of playing
live. Playing wants few choices, made fast; working in the studio wants all
of them. A Live mode beside a Studio mode was considered and turned down: a
mode is one more thing to be in the wrong one of. Vamp chooses first instead,
and the player changes the choice afterwards.

A first version loaded the patch on a tap with the browser kept shut, and
opened the browser on a hold. Ben turned it round before it reached the rig:
the patch should load *and* the browser open, so drilling down needs no second
gesture, and recording is what puts the browser away.

## Decision
- **Each Place can have one default patch.** A tap on the Place loads it and
  opens the browser on the patch's own folder, its tile outlined. A Place
  without one opens where it was left, as before.
- **It lands on the selected track while that has no clip** (and no take
  waiting for its bar), else on a new one. Only the *selected* track is ever
  reused, never another empty one: a default that replaced the sound of a
  track elsewhere would not be noticed. So a tap on another Place, before
  anything is recorded, replaces the sound on the same track.
- **A sound picked from the Place is not undone by a tap on it.** When the
  track already holds one, the browser only opens.
- **A default loads on a tap that opens the browser, or that goes from one
  Place's instruments to another's.** Not on a second tap on the open Place
  (which goes to its top), among samples or effects, or during a replace.
- **A take starting on the selected track closes the browser**, from the press
  (the pedal's, or a tap on the slot) and not the bar line. Picking a patch
  closes it as it always has. **The lock holds it open through both.**
- **Choosing one: Settings → Library, or a hold.** Settings lists the Places
  with their defaults; Choose opens the browser on the Place, the next patch
  tapped is its default, nothing loads, and Settings comes back. In the
  browser, holding an instrument or kit tile (`HOLD_MS`) makes it the default,
  and holding the default takes it off. A star marks it.
- **Defaults are the Mac's** (`logs/sidebar.json`, `/api/sidebar`), so every
  device has the same ones. One whose file is missing is left out and kept.

## Consequences
- A part is one tap and the pedal, and changing the sound is one more tap.
- A Place with a default cannot be opened just to look around: the tap puts
  its patch on a track. + MIDI opens the browser without one, and the swap pill
  still changes the sound of a track that has a loop.
- An instrument already on the selected clip-less track is replaced by a tap
  on another Place.
- Readying several empty tracks ahead of time still takes + MIDI: Place taps
  in a row land on one track until it has a clip.

## Tags
`browser`, `gestures`, `presets`, `settings`, `workflow`
