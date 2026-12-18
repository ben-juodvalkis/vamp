# ADR-566: The Move pad hold is removed

## Status
**Accepted** (2026-12-17). Supersedes ADR-432.

## Context
ADR-432 made a Move pad held for 300 ms scope the iPad to a pad: the bridge
timed every pad note, the surface named the pad Live had selected, and the
interface pressed it on `drumPadScope` as an external hold.

In play it fired by accident. On 2026-12-17 the iPad's focused pad kept
changing when Ben hit pads on the Move. Live's log showed holds at
17:23:18, 17:37:42 and 17:39:00, each from an ordinary hit that stayed
down 0.43 to 0.5 s, two of them right after a foot-pedal tap. A hit that
long is normal playing, not a request to edit a pad. The pad it focused
was also not always the pad struck: the hold names Live's selected pad,
and at 17:37:42 a hit on the Move's first pad (tag 68) focused pad 37.

## Decision
Remove the pad hold everywhere. The bridge ignores the Move's notes. The
surface drops `/looping/v3/move/pad_hold` and never sends
`/looping/v3/drum/pad_hold`. The interface drops the handler, the external
holds on `drumPadScope` (`pressExternal`, `releaseExternal`,
`releaseExternalHolds`, `externalPointerId`) and the handshake's
accept-listener hook, which had no other user. `midiControllers.move.padNotes`
leaves the config.

The Move's knobs are untouched, and a pad on the glass is scoped as
before.

## Consequences
- Holding a Move pad does nothing in Vamp. Live still plays it and still
  selects it.
- The surface change needs a full Live restart; until then the old surface
  still answers the address, but the bridge no longer sends it.
