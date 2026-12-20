# ADR-570: A slim strip of extras over the effect rows

## Status
**Superseded** by ADR-576 (2026-12-20), the chain strip. Was Accepted (2026-12-18). Amends ADR-563 and ADR-569. Interface only; no
Live restart.

## Context
An effect added with the + (ADR-569) that has no place on the rows opened
its view once, when it landed, and could not be reached again after another
view. Ben asked how he would get back to a Saturator. Three ways were put to
him: this strip, lit chips behind the + (two taps, nothing on the main
screen saying the effect is there, no second copies), and stepping through
devices from the central view (beside the arrows that move them). He chose
the strip.

## Decision
- While the chain holds an effect the rows cannot reach, a 32px strip stands
  over them: one chip per effect, its glyph in its family's ink and its
  short name, in chain order. With none, there is no strip and the rows have
  the whole section.
- **What is listed** (`effectExtras`): an effect whose type has no place,
  racks, plug-ins and Max devices included; and, where the chain holds
  several of a placed type, every copy of it, numbered. A tap makes a copy
  the one its place controls, so a list of only the others would swap under
  the finger.
- **What is not**: the instrument, the hidden devices, Permute (the strips
  open it), MidiWheels (the on-screen wheels are its control), and devices
  inside a rack.
- A tap opens the effect's view (`openEffectView`, as a chain cell's does).
  The chip whose view is up is a solid block; one switched off is grey; one
  on its way into Live is dashed.
- The strip follows the rows' scope: a latched pad's chain, a held strip's
  (where a tap opens nothing, as in the chain).
- The + stands at the strip's end, so it covers Roar's corner only when
  there is no strip.

## Consequences
- The rows lose 37px of height on a track with extras. Nothing moves
  sideways.
- Many extras share the width, their names shortening; ten fit in full.

## Tags
`fx`, `effects`, `layout`, `navigation`
