# ADR-588: An empty melodic clip opens in key

## Status
**Accepted** (2026-12-27; extends ADR-587)

## Context
ADR-587 gave a Drum Rack track with no clip an empty bar to step a beat
into. Any other instrument still said "No clip focused". An empty clip that
did exist showed every semitone, then folded to a single row at its first
note, so there was nowhere to put a second. Ben asked for a step sequencer
in key there.

## Decision
- **An instrument's track with no clip shows an empty bar with a row for
  each note of the song's key** (`session.rootNote`, `session.scaleName`),
  sixteen at a time. The first note makes the clip, by ADR-587's rules.
- **It opens with the root on the bottom row**, in the instrument's
  register: from E1 on the bass rail, from C3 elsewhere. The root's rows are
  shaded, where the black keys' are on other clips.
- **The page buttons move an octave**, so the root stays at the bottom.
- **A clip that was empty when opened keeps its key rows as it fills**, for
  as long as the page is loaded. Fold is off for these clips to begin with,
  and remembered apart from the others'. A clip that already had notes, or
  one being recorded, opens folded to what it plays, as before.
- **The rows follow the key.** When it moves, a note now outside it keeps a
  row, and the page keeps its bottom row.
- **Full screen over an empty bar, the clip buttons are off** when Live's
  focused clip is another track's: it is not the one on screen.

## Consequences
- A note outside the key cannot be drawn on these rows.
- The scales' notes are in `data/scales.ts` as well as `key_detect.py`; a
  surface test compares the two.

## Tags
`clip-editor`, `key`, `gesture`
