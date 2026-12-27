# ADR-587: The Note Editor Shows the Kit, Sixteen Pads at a Time

## Status
**Accepted** (2026-12-27). Interface only; no Live restart. Amends the
note editor's Fold default (ADR-528) on a Drum Rack's clip.

## Context
At full screen a Drum Rack's clip opened folded, as every clip does: only
the pads the clip already played had a row, so a new sound could not be
added from there. Switched off, Fold gave every semitone, pads or not.
Ben asked for all the pads, or at least sixteen with a way to page to the
rest (2026-12-27).

## Decision
- **On a Drum Rack the rows are the kit's pads**, played or not, the
  lowest at the bottom, sixteen at a time. A note the clip plays that has
  no pad keeps a row, so none is lost. A kit of sixteen or fewer shows
  them all, with no page buttons.
- **Up and down buttons over Even and Level turn the page**, the rows on
  screen counted under them ("1–16 of 24"). The last page is always a full
  sixteen. A dot on a button says the clip has notes that way. Dragging
  the names up or down scrolls row by row.
- **A clip opens on the page with most of its notes**; an empty one on the
  page with C1 (36).
- **It works with no clip, as the pad strip does (ADR-480).** On a Drum
  Rack track with none focused it edits the clip the track is playing;
  with none playing it is one empty bar, and the first note makes a
  one-bar clip, fires it and focuses it, so the controls above act on it.
  The slot is the strip's rule (`makeClipOnTrack`); with every slot full
  it says so.
- **Fold is kept, off by default on a Drum Rack** and remembered apart
  from the other tracks', where it stays on by default. On, it shows only
  the pads the clip plays.

## Consequences
- A row is about 52px tall on the 13" iPad.
- Quantize, Even and Level still act on the whole clip, the notes on the
  other page included, unless a row is soloed (ADR-471).
- A Drum Rack's clip no longer has the every-semitone view.
- Focusing the clip it made moves the pedal's slot to it when the pedal's
  own slot was taken.
- With another track's clip focused while this track plays, the editor
  still shows the focused one, which the controls above act on.
- Other instruments got their own empty bar in ADR-588.

## Tags
`clip-editor`, `drum-rack`, `gesture`
