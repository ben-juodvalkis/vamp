# ADR-581: Guitar and Bass are one rack

## Status
**Superseded** by [ADR-586](586-one-audio-button-slides-out-guitar-bass-and-mic.md)
(2026-12-23): the amps are two racks again. Was accepted 2026-12-22. [ADR-583](583-a-track-wears-its-amp.md) reworks the
view's sections and gives the track the amp's colour. Amends [ADR-563](563-the-fx-section-is-two-fixed-rows.md)
(the audio track's lead places) and [ADR-578](578-guitar-bass-and-mic-in-the-sidebar.md)
(the buttons a Mac starts with).

## Context
Guitar and Bass Amp were two racks, two chips, two places and two views. Ben
merged them into `GuitarBass.adg`: both amps behind one Guitar/Bass macro. The
app listed neither the file nor its switch, so a sidebar button could not load it.

## Decision
- **The `guitar` type is the merged rack**, found as `GuitarBass`, else as
  `Guitar`. A saved sidebar button that loads the Guitar loads it unchanged.
- **Bass is offered nowhere**: not in the palette, the effect rows, or a sidebar
  button's effects. A Mac with no saved sidebar starts with Guitar and Mic.
- **Guitar/Bass is two units wide** in the effect rows on an audio track, where
  the pair was. (One unit since 2026-12-22, with Pedal at its left: ADR-563.)
- **Its view starts with an Amp pair, Guitar over Bass** (macro 9: 0 or 127). Guitar shows
  Gain, Spring/Room, Tremolo and Tone; Bass shows Mix (macro 10) and Tone, the
  macros that reach it. The tile's slider is the Gain or the Mix, whichever amp
  is playing.
- **Older sets keep working.** A Guitar rack keeps macros 1-8 in the same
  places, so it opens the same view without the pair. A Bass Amp keeps its own
  tile and view, and a button saved with it still loads it while the file is there.

## Consequences
- The Bass chip's track name goes with it: the chip names an audio track Guitar.
  A sidebar button names its track for itself.
- The macro numbers are the rack's contract. Moving Guitar/Bass or Bass Mix off
  macros 9 and 10 breaks the pair or the Mix.
