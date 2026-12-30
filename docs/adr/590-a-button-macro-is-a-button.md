# ADR-590: A rack macro that is a switch is a button

## Status
**Accepted** (2026-12-30). Needs a Live restart (a new row on the surface);
until then every macro is a knob. Amends ADR-532's panel.

## Context

Live 13 can show a rack's macro as a button. Vamp drew it as a knob, with a
whole turn for two states. The setting is saved in the rack (`MacroAppearance`,
1 for a button), but Live's Python API has nothing for it (13.0b32,
`docs/reference/live-api-measurements.md`). What the API does give is Live's
label for any value: a button macro says "Off" up to 63 and "On" above.

## Decision

- **A macro is a switch when Live's label for it takes exactly two values
  over its travel**, changing once. The surface asks at six points and sends
  the switches and their two labels as one row (`macro_switches`) on Audio,
  Instrument and MIDI Effect Racks. The labels, not the words "On" and "Off",
  so it holds in any language and for a two-way choice ("12 dB" / "24 dB").
- **Not the preset file.** It would miss a rack never saved, or changed since.
- **A knob mapped to a two-state control alone counts too.** It has nothing
  between its two ends to dial.
- **The button sits where the knob was**, in the rack's view (with Live's
  word for its state) and on the rack's face in the effect chain. A tap writes
  the macro's other end, 0 or 127.

## Consequences

- No listener is known to fire when a macro's appearance is changed in Live.
  The surface re-reads when a macro moves, is renamed or is mapped, and
  whenever the rack is shown afresh, so a change made in Live may wait for the
  next of those.
- It latches. Live has no momentary setting that we have seen.
- Drum Racks keep their own macros (ADR-428).

## Tags
`racks`, `macros`, `central-view`, `chain-overview`, `wire-protocol`, `live-13`
