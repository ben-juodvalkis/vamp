# ADR-582: The strips have no new-track buttons

## Status
**Accepted** (2026-12-22). Supersedes [ADR-464](464-new-audio-and-new-midi-buttons.md).

## Context
+ Audio and + MIDI took a strip's width at the end of the strips row. The
sidebar now makes tracks: a folder button's tap loads its patch (ADR-577), and
an audio button makes a track ready to record (ADR-578, ADR-579).

## Decision
- The buttons are gone, and the strips take their width. The master strip stays
  pinned at the row's right end.
- The wire keeps `prepare_for_preset`'s `new` target: a sidebar audio button
  sends it.

## Consequences
- An empty MIDI track, with no instrument, is made in Live.
- A sidebar with no audio button has no way to make an audio track. Settings →
  Sidebar adds one.
