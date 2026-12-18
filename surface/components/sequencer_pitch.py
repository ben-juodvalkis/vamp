"""Pitch: the one place the Permute engine shifts a track.

Two lanes can ask for it, the pitch lane (a pitch step) and the shuffle lane
(an octave step, ADR-570). Each asks for an octave and they **add up**: both at
once are two octaves. :meth:`_wanted_shift` is the sum and :meth:`_sync_pitch`
applies it in one write, so going from one octave to two never passes through
none. A third lane adds its term to ``_wanted_shift``.

Where it goes, by the track's class (``SequencerComponent``'s module doc,
**Pitch**): the drum rack's shift term, a Simpler's ``Transpose``, the notes of
a MIDI clip, or an audio clip's ``pitch_coarse``. Every route takes the shift
wanted in semitones, remembers home, and takes 0 as "go home". The first two
need no clip, so they alone could reach a track playing the Arrangement: there
the shift wanted is 0 (the engine is for Session clips and live playing).

:class:`PitchMixin` is inherited by ``SequencerComponent``; it leans on the
host's note I/O (``_read_notes``, ``_apply_notes``, ``_note_id``,
``_note_pitch``), ``_read_value``, ``_drum_vm`` and ``_warn_once``.
"""

from __future__ import annotations

from typing import Dict, Optional

from ._common import LOM_ERRORS
from .sequencer_temperature import MIDI_PITCH_MAX

OCTAVE_SEMITONES = 12
PITCH_COARSE_MIN = -48
PITCH_COARSE_MAX = 48


def _plays_arrangement(track) -> bool:
    """Whether ``track``, with no Session clip playing, follows an Arrangement
    that has clips for it. One with none is a track played live, and so is a
    take being recorded there: both keep their octaves."""
    try:
        if bool(track.back_to_arranger):  # it was taken over by the Session
            return False
        return any(not c.is_recording for c in track.arrangement_clips)
    except LOM_ERRORS:
        return False


class PitchMixin:
    """``SequencerComponent``'s pitch shifting."""

    @staticmethod
    def _wanted_shift(inst) -> int:
        """The semitones the lanes ask for now, added up; none while the
        track plays the Arrangement."""
        if inst.clip_state is None and _plays_arrangement(inst.track):
            return 0
        octaves = int(inst.pitch.last_value == 1) + int(inst.slices.octave)
        return octaves * OCTAVE_SEMITONES

    def _sync_pitch(self, inst) -> None:
        shift = self._wanted_shift(inst)
        if inst.rack is not None:
            self._set_drum_shift(inst, shift)
        elif inst.simpler_param is not None:
            self._shift_simpler(inst, shift)
        elif inst.clip_state is not None:
            self._set_clip_pitch(inst, inst.clip_state, shift)
        # Nothing playing: it lands on the next clip through ``_on_clip_changed``.

    def _restore_held_pitch(self, inst) -> None:
        """Home for the routes that need no clip (the clip's own is undone
        with the clip's other state)."""
        self._set_drum_shift(inst, 0)
        if inst.simpler_param is not None:
            self._shift_simpler(inst, 0)
        inst.simpler_home = None
        inst.simpler_written = None

    def _set_drum_shift(self, inst, shift: int) -> None:
        if inst.drum_shift == shift:
            # A step-off with nothing shifted writes nothing (the fat
            # device's ``hasShifted`` gate): the first step after start,
            # and every off-to-off, must not touch the rack.
            return
        inst.drum_shift = shift
        if self._drum_vm is None:
            self._warn_once(inst.device_path, "drum_vm", "no DrumVirtualMacroComponent; drum pitch shift dropped")
            return
        try:
            if inst.pad_note is not None:
                self._drum_vm.set_pad_sequencer_shift(inst.rack, inst.rack_path, inst.pad_note, shift)
            else:
                self._drum_vm.set_sequencer_shift(inst.rack, inst.rack_path, shift)
        except Exception as e:
            self._warn_once(inst.device_path, "drum_shift", "sequencer shift raised: %s: %s" % (type(e).__name__, e))

    def _shift_simpler(self, inst, shift: int) -> None:
        """The Simpler's ``Transpose``, ``shift`` above its own value, clamped
        ±48. A re-pitch made while shifted is adopted (the audio rule)."""
        if not shift and inst.simpler_written is None:
            return
        cur = self._read_value(inst.simpler_param)
        if cur is None:
            self._warn_once(inst.device_path, "simpler_read", "Simpler Transpose read failed")
            return
        home, target = self._from_home(int(round(cur)), inst.simpler_home, inst.simpler_written, shift)
        if not self._write_simpler(inst, target):
            return
        inst.simpler_home, inst.simpler_written = (home, target) if shift else (None, None)

    def _shift_audio(self, inst, cs, shift: int) -> None:
        """``pitch_coarse``, ``shift`` above the clip's own value, clamped
        ±48. A re-pitch made while shifted is adopted (ADR-019)."""
        if not shift and not cs.pitch_applied:
            return
        cur = self._read_pitch_coarse(inst, cs.clip)
        if cur is None:
            return
        home, target = self._from_home(cur, cs.pitch_coarse_home, cs.pitch_coarse_written, shift)
        if not self._write_pitch_coarse(inst, cs.clip, target):
            return
        cs.pitch_coarse_home, cs.pitch_coarse_written = (home, target) if shift else (None, None)
        cs.pitch_applied = bool(shift)
        cs.pitch_shift = target - home if shift else 0

    @classmethod
    def _from_home(cls, cur: int, home: Optional[int], written: Optional[int], shift: int):
        """``(home, what to write)`` for a value reading ``cur`` now. If it no
        longer reads what the engine wrote, the user moved it meanwhile and
        home moves by as much."""
        if home is None or written is None:
            home = cur
        else:
            home += cur - written
        return home, cls._clamp_coarse(home + shift)

    def _set_clip_pitch(self, inst, cs, shift: int) -> None:
        if cs.is_audio:
            self._shift_audio(inst, cs, shift)
        elif cs.is_midi:
            self._shift_notes(inst, cs, shift)

    def _shift_notes(self, inst, cs, shift: int) -> None:
        """Every note of the clip to ``shift`` above its own pitch (ids
        preserved). Each note's delta is remembered, so it goes back by
        exactly what it was given; one added while shifted has none, and
        keeps its pitch when the shift ends."""
        if shift == cs.pitch_shift:
            return
        vec = self._read_notes(inst, cs.clip)
        if vec is None:
            return
        changed = False
        deltas: Dict[int, int] = {}
        for note in vec:
            nid, pitch = self._note_id(note), self._note_pitch(note)
            if nid is None or pitch is None:
                continue
            held = cs.pitch_deltas.get(nid, 0)
            own = max(0, pitch - held)
            delta = max(0, min(shift, MIDI_PITCH_MAX - own))
            if delta:
                deltas[nid] = delta
            if own + delta != pitch:
                note.pitch = own + delta
                changed = True
        if changed and not self._apply_notes(inst, cs, vec):
            return
        cs.pitch_deltas = deltas
        cs.pitch_applied = bool(shift)
        cs.pitch_shift = shift

    def _write_simpler(self, inst, value: int) -> bool:
        try:
            inst.simpler_param.value = float(value)
            return True
        except LOM_ERRORS as e:
            self._warn_once(inst.device_path, "simpler_write", "Simpler Transpose write raised: %s" % e)
            return False

    def _read_pitch_coarse(self, inst, clip) -> Optional[int]:
        try:
            return int(round(float(clip.pitch_coarse)))
        except (LOM_ERRORS, ValueError) as e:
            self._warn_once(inst.device_path, "pitch_coarse_read", "pitch_coarse read raised: %s" % e)
            return None

    def _write_pitch_coarse(self, inst, clip, value: int) -> bool:
        try:
            clip.pitch_coarse = int(value)
            return True
        except LOM_ERRORS as e:
            self._warn_once(inst.device_path, "pitch_coarse_write", "pitch_coarse write raised: %s" % e)
            return False

    @staticmethod
    def _clamp_coarse(v) -> int:
        return int(max(PITCH_COARSE_MIN, min(PITCH_COARSE_MAX, int(round(v)))))
