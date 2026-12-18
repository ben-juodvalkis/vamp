"""The shuffle lane (ADR-567): Permute re-orders the playing clip by moving
its playback position. The clip itself is never edited.

The lane is ``Slice 1 … 16`` (which slice each step plays, 1-based),
``Slice Length`` and ``Slice Rate``. Step ``i`` holding ``i`` is the clip as
it is, so a fresh device does nothing and reads nothing.

A slice is counted from where the clip would naturally be when the pattern's
cycle began, so a pattern shorter than the clip shuffles each stretch of it
in turn, and a pattern of untouched steps is the clip playing straight
through, whatever the two lengths.

How a jump is made: ``Clip.scrub(position)`` waits for the next line of
Live's global launch quantization, and reads that quantization at the call.
So the step's own grid is set, the scrub called and released, and the
quantization put back, all in one call from the tick. Live then lands the
jump on the line itself. Measured 2026-12-18 (``owner/probes/
clip_jump_dense_run.js``): within 0.1 ms of the grid on every step down to
1/32, for a MIDI clip and for an audio clip with ``ram_mode`` on, called
45-110 ms ahead. An audio clip streaming from disk needs ~205 ms and holds
one pending jump, so fast patterns would drop: the lane turns RAM on.

Where the clip is gets read before every jump, never remembered: a jump that
was missed or landed late is put right at the next step. What IS remembered
is ``origin``, the song beat at which the clip's loop began, from which its
natural position follows. It is read off the clip while the lane has not
moved it, and again after the clip is launched anew.
"""

from __future__ import annotations

import logging
import math
from typing import Optional, Tuple

from . import sequencer_math as sm
from ._common import LOM_ERRORS

logger = logging.getLogger("looping")

KIND_SLICE = "slice"
SLICE_STEPS = 16
SLICE_STEP_ROLES = tuple("slice%d" % i for i in range(1, SLICE_STEPS + 1))

#: How long before a step's line the jump is asked for, and the share of a
#: short step it may take (a jump asked for before the previous line has
#: passed would land on that one).
LEAD_MS = 75.0
MAX_LEAD_SHARE = 0.6
#: Less notice than this and the jump may miss its line and land a whole
#: step late: the step is left out instead.
MIN_NOTICE_MS = 12.0
#: Beats of disagreement that count as "already there", and within which a
#: clip's loop start is taken to sit on a 1/16 line: the position and the
#: song time are two reads.
SAME_PLACE_BEATS = 0.05
SNAP_BEATS = 0.03

#: ``Song.Quantization`` numbers for the lane's grids, finest first:
#: ``(beats, number)``. A longer step uses 1/4: its lines are all on it.
_GRIDS: Tuple[Tuple[float, int], ...] = ((0.25, 11), (0.5, 9), (1.0, 7))


def quantization_for(step_beats: float) -> int:
    best = _GRIDS[0][1]
    for beats, number in _GRIDS:
        if step_beats >= beats - 1e-6:
            best = number
    return best


def apart(a: float, b: float, loop: float) -> float:
    """Distance between two positions in a loop, the short way round."""
    d = (a - b) % loop
    return min(d, loop - d)


class SliceState:
    """One Permute's shuffle lane at runtime."""

    __slots__ = ("k", "clip_id", "origin", "loop", "moved", "relaunch", "pattern")

    def __init__(self) -> None:
        self.k: Optional[int] = None      # the step decided last, counted from song start
        self.pattern: Tuple[int, int, int] = (0, 0, 0)  # step, ticks per step, length (the probe)
        self.forget()

    def forget(self) -> None:
        """The clip is where Live put it."""
        self.clip_id: Optional[int] = None
        self.origin: Optional[float] = None
        self.loop: Tuple[float, float] = (0.0, 0.0)
        self.moved = False
        self.relaunch = False

    def reset(self) -> None:
        self.k = None
        self.forget()


class SliceMixin:
    """``SequencerComponent``'s shuffle lane. Runs on the tick only."""

    def _slice_at(self, inst, step: int, length: int) -> int:
        """The 0-based slice ``step`` plays. A value past the length (the
        pattern was shortened) wraps into it."""
        v = inst.values.get(SLICE_STEP_ROLES[step])
        try:
            return (int(round(float(v))) - 1) % length
        except (TypeError, ValueError):
            return step

    def _slices_shuffled(self, inst, length: int) -> bool:
        return any(self._slice_at(inst, i, length) != i for i in range(length))

    def _tick_slices(self, inst, song_time: float, tempo: float, numer: int) -> None:
        if inst.pad_note is not None:  # a pad has no playback position of its own
            return
        s = inst.slices
        if s.moved:
            self._watch_relaunch(inst, s)
        tps = sm.ticks_for_rate_enum(inst.values.get("sliceRate"), numer)
        length = min(SLICE_STEPS, sm.clamp_length(inst.values.get("sliceLength")))
        step_beats = tps / float(sm.TICKS_PER_QUARTER_NOTE)
        per_ms = tempo / 60000.0
        lead = min(LEAD_MS * per_ms, step_beats * MAX_LEAD_SHARE)
        k = int(math.floor((song_time + lead) / step_beats))
        if k == s.k:
            return
        s.k = k
        step = k % length
        s.pattern = (step, tps, length)
        self._emit_step(inst, KIND_SLICE, step)
        if not s.moved and not self._slices_shuffled(inst, length):
            return
        cs = inst.clip_state
        if cs is None:
            s.forget()
            return
        line = k * step_beats
        if line - song_time < MIN_NOTICE_MS * per_ms:
            self._counters["slice_skips"] += 1
            return
        try:
            self._play_slice(inst, s, cs, song_time, line, step, length, step_beats)
        except LOM_ERRORS as e:
            self._warn_once(inst.device_path, "slices", "slice jump raised: %s: %s" % (type(e).__name__, e))

    def _play_slice(self, inst, s, cs, song_time, line, step, length, step_beats) -> None:
        clip = cs.clip
        if not bool(clip.looping) or bool(clip.is_recording):
            return
        if cs.is_audio:
            if not bool(clip.warping):
                self._warn_once(inst.device_path, "slices_unwarped", "the clip is not warped; nothing to shuffle by")
                return
            if not bool(clip.ram_mode):
                clip.ram_mode = True
        start, end = float(clip.loop_start), float(clip.loop_end)
        loop = end - start
        if loop <= 0:
            return
        if s.clip_id != cs.clip_id:
            s.forget()
            s.clip_id = cs.clip_id
        pos = float(clip.playing_position)
        if not start - SAME_PLACE_BEATS <= pos < end + SAME_PLACE_BEATS:
            return  # playing a lead-in before the loop
        if not s.moved or s.origin is None:
            s.origin = self._snap(song_time - (pos - start))
        elif s.loop != (start, loop):
            # The loop was edited while the lane holds the clip away from
            # home: home keeps the place it had, counted from the new loop.
            old_start, old_loop = s.loop
            home = old_start + (song_time - s.origin) % old_loop
            if start <= home < end:
                s.origin = self._snap(song_time - (home - start))
        s.loop = (start, loop)
        wanted = (line - s.origin + (self._slice_at(inst, step, length) - step) * step_beats) % loop
        if loop - wanted < 1e-3:
            wanted = 0.0
        due = (pos - start + line - song_time) % loop
        if apart(wanted, due, loop) > SAME_PLACE_BEATS:
            self._jump_clip(clip, start + wanted, quantization_for(step_beats))
            self._counters["slice_jumps"] += 1
            s.moved = True
        elif apart(wanted, (line - s.origin) % loop, loop) <= SAME_PLACE_BEATS and not self._slices_shuffled(inst, length):
            s.moved = False  # home, and staying there

    def _jump_clip(self, clip, position: float, grid: int) -> None:
        """One jump on the next ``grid`` line. The launch quantization is the
        user's: whatever happens here, it goes back."""
        song = self._song
        base = song.clip_trigger_quantization
        flip = int(base) != grid
        if flip:
            self._hold_quantization(True)
        try:
            if flip:
                song.clip_trigger_quantization = grid
            clip.scrub(position)
            clip.stop_scrub()
        finally:
            if flip:
                try:
                    song.clip_trigger_quantization = base
                finally:
                    self._hold_quantization(False)

    def _hold_quantization(self, held: bool) -> None:
        if self._quantization_hold is not None:
            self._quantization_hold(held)

    @staticmethod
    def _snap(beat: float) -> float:
        line = round(beat * 4.0) / 4.0
        return line if abs(line - beat) <= SNAP_BEATS else beat

    def _watch_relaunch(self, inst, s) -> None:
        """The moved clip was launched again: once the launch has happened,
        Live has put it at its start, so where home is gets read afresh."""
        try:
            waiting = int(inst.track.fired_slot_index) == inst.slot_idx
        except (AttributeError, ValueError) + tuple(LOM_ERRORS):
            return
        if waiting:
            s.relaunch = True
        elif s.relaunch:
            s.forget()

    def _restore_slices(self, inst, reason: str) -> None:
        """Send the clip home when the lane lets go while it plays (the
        device was deleted, the surface is leaving). After a stop Live
        starts the clip from its beginning anyway."""
        s, cs = inst.slices, inst.clip_state
        try:
            if s.moved and cs is not None and s.origin is not None and self._read_is_playing():
                now = self._read_song_time()
                start, loop = s.loop
                if now is not None and loop > 0:
                    ahead = now + LEAD_MS * self._read_tempo() / 60000.0
                    line = math.ceil(ahead * 4.0) / 4.0
                    self._jump_clip(cs.clip, start + (line - s.origin) % loop, _GRIDS[0][1])
        except LOM_ERRORS as e:
            self._warn_once(inst.device_path, "slices_home", "%s: sending the clip home raised: %s" % (reason, e))
        s.reset()
