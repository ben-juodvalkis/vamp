# ADR-565: Auto-record needs Vamp running

## Status
**Accepted** (2026-12-11).

## Context
Auto-record (arm arrangement record on Play, Save As on Stop) gated only on
the `auto_capture` toggle. Quitting Vamp for Mac left the toggle on in the
surface, so Live kept arming arrangement record on every Play with Vamp
gone, and with no bridge there was no Save As dialog for the take either.
Arm-follows-selection already required the server's heartbeat
(`compose_auto_arm_gate`); capture had been left off it so a dev session
could force capture on, which still holds while the dev server runs.

## Decision
`compose_capture_gate(session_settings, server_presence)` is the toggle
**AND** `ServerPresenceComponent.server_present()`, as the auto-arm gate is.
When Vamp (or `npm run dev` / `npm run ipad`) quits, its heartbeat stops and,
after the grace window (6 s), Play no longer arms record. Relaunching restores
auto-record with no change to the toggle. A dropped presence component reads
as off.

The gate is still checked only on the Play edge. A take armed while Vamp was
up is still disarmed and its start marker rewound on Stop (ownership-based
cleanup), even if Vamp quit mid-take.

## Consequences
- With Vamp quit, Live behaves as plain Live: Play does not record.
- Needs a full Live restart to take effect.
