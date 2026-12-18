"""Silence: the one place the Permute engine mutes a track.

Two lanes can ask for it, the mute lane (a mute step) and the shuffle lane (a
step that is off, ADR-569). They only say what they want; :meth:`_silent` is
the one answer and :meth:`_sync_silence` applies it, so neither lane's end
unmutes what the other still holds. A third lane adds its term to ``_silent``.

How: the notes of a MIDI clip, an audio clip's ``gain``, and the gate a Max
device on the track listens to (``SequencerComponent``'s module doc, **Mute**).

:class:`MuteMixin` is inherited by ``SequencerComponent``; it leans on the
host's note I/O (``_read_notes``, ``_apply_notes``), ``_instances``,
``_gate_emit``, ``_counters`` and ``_warn_once``.
"""

from __future__ import annotations

from typing import Optional

from ._common import LOM_ERRORS
from .LOMListeners import _safe_int_id

#: Private Surf→M4L wire, the mirror of ``/looping/permute/step``'s
#: M4L→Surf: the mute lane's state for one track, sent straight to a Max
#: device's own ``udpreceive`` rather than through the bridge (the route
#: ``owner/Max Patches/foot-trigger.js`` already uses inbound). Args are
#: ``(trackIndex:int, open:int 0|1)``.
#:
#: It exists because every other way this engine silences something is a
#: LOM write, and Live records **one undo step per parameter write**: a
#: mute lane at a 1/16 rate fills the undo stack with the engine's own
#: bookkeeping. A device that gates what it *plays* costs nothing there —
#: and on an instrument that free-runs it is the only thing that works at
#: all, since there is no clip for a mute to land on. A macro route was
#: tried for this on 2026-09-17 and removed the same day for exactly the
#: undo reason, and because the knob it flipped is one a performer plays.
V3_PERMUTE_GATE_ADDRESS = "/looping/permute/gate"
#: How often the gate is re-stated while the engine is on. The receiving
#: device fails OPEN if nothing arrives for a few seconds, so this is both
#: what keeps a shut gate shut and what heals a dropped datagram — a lost
#: "open" costs one heartbeat of silence instead of the rest of a set.
GATE_HEARTBEAT_S = 1.0


class MuteMixin:
    """``SequencerComponent``'s muting."""

    @staticmethod
    def _silent(inst) -> bool:
        """Whether the track is to be silent now: a mute step, or a step of
        the shuffle lane that is off. One answer, so neither lane's end
        unmutes what the other still holds."""
        return inst.mute.last_value == 0 or inst.slices.resting

    def _sync_silence(self, inst) -> None:
        # The gate is how a clip-less instrument hears this at all, so it
        # goes out whether or not there is a clip below.
        silent = self._silent(inst)
        self._emit_gate(inst, not silent)
        self._apply_mute(inst, silent)

    def _apply_mute(self, inst, muted: bool) -> None:
        """``note.mute`` on the playing MIDI clip / clip ``gain`` on audio."""
        cs = inst.clip_state
        if cs is None:
            return  # lands on the next clip through _on_clip_changed
        self._set_clip_mute(inst, cs, muted)

    def _set_clip_mute(self, inst, cs, muted: bool) -> None:
        if cs.is_audio and inst.pad_note is None:  # a pad has no audio clip to silence
            self._mute_audio(inst, cs, muted)
        elif cs.is_midi:
            self._mute_notes(inst, cs, muted)

    def _mute_notes(self, inst, cs, on: bool) -> None:
        """Mute every unmuted note, remembering which; unmute only those.

        A pad instance mutes what sits on its pad now and unmutes its
        remembered ids *wherever they are*: the kit's Temperature may have
        moved them to another pad since (``_settle_pads`` keeps the mute on
        the pad in between — ADR-435 addendum)."""
        if on == cs.mute_applied:
            return
        vec = self._read_notes(inst, cs.clip, whole=not on)
        if vec is None:
            return
        changed = False
        if on:
            muted_ids: set = set()
            for note in vec:
                nid = self._note_id(note)
                if nid is None or self._note_muted(note):
                    continue
                note.mute = True
                muted_ids.add(nid)
                changed = True
            if changed and not self._apply_notes(inst, cs, vec):
                return
            cs.muted_ids = muted_ids
            cs.mute_applied = True
        else:
            for note in vec:
                nid = self._note_id(note)
                if nid is None or nid not in cs.muted_ids:
                    continue
                note.mute = False
                changed = True
            if changed and not self._apply_notes(inst, cs, vec):
                return
            cs.muted_ids = set()
            cs.mute_applied = False

    def _mute_audio(self, inst, cs, on: bool) -> None:
        """Clip ``gain`` → 0 while muted, back to what it was after — or to
        what the user set meanwhile (``adopt_gain``).

        The state changes before the write, because Live fires the clip's
        ``gain`` listener inside it: the clip view reads that echo through
        ``held_gain``, and must see the 0 as held and the restore as not."""
        if on == cs.mute_applied:
            return
        if on:
            home = self._read_gain(inst, cs.clip)
            if home is None:
                return
            cs.gain_home, cs.mute_applied = home, True
            if not self._write_gain(inst, cs.clip, 0.0):
                cs.gain_home, cs.mute_applied = None, False
        else:
            home = cs.gain_home if cs.gain_home is not None else 1.0
            cs.gain_home, cs.mute_applied, cs.gain_rezero = None, False, False
            if not self._write_gain(inst, cs.clip, home):
                cs.gain_home, cs.mute_applied = home, True

    def _emit_gate(self, inst, is_open: bool) -> None:
        """Tell a Max device on this track whether the mute lane is letting
        sound through — 1 open, 0 shut.

        Track-level instances only. A pad Permute's mute is scoped to its
        pad and this wire names a *track*, so emitting one would claim
        authority over the whole track's sound on a pad's behalf.
        """
        if self._gate_emit is None or inst.pad_note is not None:
            return
        try:
            self._gate_emit(V3_PERMUTE_GATE_ADDRESS, (inst.track_idx, 1 if is_open else 0))
        except Exception as e:
            self._warn_once(
                inst.device_path, "gate_emit",
                "gate emit raised: %s: %s" % (type(e).__name__, e),
            )
            return
        self._counters["gate_emits"] += 1

    def _beat_gates(self) -> None:
        """Re-state every track-level gate. Idempotent by design — the
        receiver holds the state and only restarts its fail-open timer —
        so this is cheap to repeat and is what makes a dropped datagram
        cost a heartbeat instead of a silent instrument. ``last_value``
        is None before the first transition, which reads as open."""
        for inst in list(self._instances.values()):
            self._emit_gate(inst, not self._silent(inst))

    def held_gain(self, clip) -> Optional[float]:
        """The gain a mute step holds ``clip`` away from — what it puts back
        when the step ends — or None when no mute step holds the clip. The
        clip view shows this instead of the 0 the clip reads, so its fader
        does not drop to the floor on every mute step."""
        for cs in self._gain_holds(clip):
            return cs.gain_home
        return None

    def adopt_gain(self, clip, value: float, rezero: bool = False) -> bool:
        """A gain set on ``clip`` while a mute step holds it at 0 becomes the
        gain the step puts back, and the clip stays silent until then. True
        when a step holds the clip: the caller must not write it.
        ``rezero``: the value already reached the clip (an edit made in Live
        itself), so the next tick writes the 0 back."""
        holds = self._gain_holds(clip)
        for cs in holds:
            cs.gain_home = float(value)
            if rezero:
                cs.gain_rezero = True
        return bool(holds)

    def _gain_holds(self, clip) -> list:
        cid = _safe_int_id(clip)
        if cid is None:
            return []
        return [
            inst.clip_state for inst in self._instances.values()
            if inst.clip_state is not None
            and inst.clip_state.clip_id == cid
            and inst.clip_state.is_audio
            and inst.clip_state.mute_applied
            and inst.clip_state.gain_home is not None
        ]

    def _read_gain(self, inst, clip) -> Optional[float]:
        try:
            return float(clip.gain)
        except (LOM_ERRORS, ValueError) as e:
            self._warn_once(inst.device_path, "gain_read", "gain read raised: %s" % e)
            return None

    def _write_gain(self, inst, clip, value: float) -> bool:
        try:
            clip.gain = float(value)
            return True
        except LOM_ERRORS as e:
            self._warn_once(inst.device_path, "gain_write", "gain write raised: %s" % e)
            return False
