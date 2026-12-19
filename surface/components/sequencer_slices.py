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
moved it, and again whenever the clip is somewhere neither its own playing
nor the lane's last jump would have put it (it was launched again).

**Temperature** (ADR-568) plays a variation of the pattern and never writes
one: the ``Slice`` parameters stay as they were drawn, so 0 is the drawn
pattern again on the next step. Each pass of the pattern draws one random
number a step; a step deviates while Temperature is above its number, so
turning it up adds deviations to the ones already heard and turning it down
takes them away. See :func:`vary`.

**Rests** (ADR-569): a ``Slice`` of 0 is a step that is off. The track is
silent for it, by the mute lane's own means (``sequencer_mute``), and the clip
is left to play on unheard until the next step that is on.

**Octaves** (ADR-570): a step whose ``Slice Octave`` is on plays an octave up,
by the pitch lane's own means (``sequencer_pitch``), on top of what that lane
asks for. It belongs to the step, not
to the slice the step plays.

**Ratchets** (ADR-573): a step whose ``Slice Ratchet`` is 2, 3 or 4 plays its
slice that many times inside the step, each repeat a jump back to the slice's
start on its own line. A repeat can only land on a line Live's launch
quantization has (1/32 the finest, 1/16 and 1/8 triplets among them), so a
count with no such line plays the most repeats that have one
(:func:`ratchet_grid`): a 1/16 step repeats twice at most. The lane's lead is
set by the finest grid in use, so no jump is asked for while the one before it
still waits (a clip holds one).
"""

from __future__ import annotations

import logging
import math
from typing import List, Optional, Sequence, Tuple

from . import sequencer_math as sm
from ._common import LOM_ERRORS

logger = logging.getLogger("looping")

KIND_SLICE = "slice"
#: As ``SequencerComponent`` names it, which imports this module.
V3_PERMUTE_STEP_ADDRESS = "/looping/v3/permute/step"
SLICE_STEPS = 16
SLICE_STEP_ROLES = tuple("slice%d" % i for i in range(1, SLICE_STEPS + 1))
SLICE_OCTAVE_ROLES = tuple("sliceOctave%d" % i for i in range(1, SLICE_STEPS + 1))
SLICE_RATCHET_ROLES = tuple("sliceRatchet%d" % i for i in range(1, SLICE_STEPS + 1))
#: The most times a step may play its slice.
MAX_RATCHET = 4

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

#: Beats the clip may be from where it was expected before it is taken to
#: have been moved by someone else, and the beats the song may be from where
#: the clock says before its position is taken to have been moved.
MOVED_BEATS = 0.12
SEEK_BEATS = 0.25
#: The notice a jump home asks for when it is the lane's last.
HOME_NOTICE_MS = 45.0

#: What a step that is off plays.
REST = -1

#: ``Song.Quantization`` numbers for the lane's grids, finest first:
#: ``(beats, number)``. A longer step uses 1/4: its lines are all on it.
_GRIDS: Tuple[Tuple[float, int], ...] = ((0.25, 11), (0.5, 9), (1.0, 7))
#: Launch quantization number → beats; 1-4 are bars (8, 4, 2, 1).
_LAUNCH_BARS = {1: 8, 2: 4, 3: 2, 4: 1}
_LAUNCH_BEATS = {5: 2.0, 6: 4 / 3.0, 7: 1.0, 8: 2 / 3.0, 9: 0.5, 10: 1 / 3.0, 11: 0.25, 12: 1 / 6.0, 13: 0.125}
#: The grids a ratchet's repeats may land on: within a beat, every line Live
#: has, and the half-note triplet for a bar's step in three. Whole beats use 1/4.
_REPEAT_GRIDS = {q: b for q, b in _LAUNCH_BEATS.items() if b <= 4 / 3.0 + 1e-9}


def quantization_for(step_beats: float) -> int:
    best = _GRIDS[0][1]
    for beats, number in _GRIDS:
        if step_beats >= beats - 1e-6:
            best = number
    return best


def _repeat_grid(beats: float) -> Optional[int]:
    """The ``Song.Quantization`` whose lines are ``beats`` apart, or None."""
    for q, b in _REPEAT_GRIDS.items():
        if abs(b - beats) < 1e-6:
            return q
    if beats >= 1.0 - 1e-6 and abs(beats - round(beats)) < 1e-6:
        return 7
    return None


def ratchet_grid(step_beats: float, count: int) -> Tuple[int, float, int]:
    """How a step of ``step_beats`` plays a ratchet of ``count``: the repeats
    it really makes, the beats between them, and the grid they land on. Fewer
    than asked when Live has no line for the count; 1 is no ratchet."""
    for n in range(max(1, min(MAX_RATCHET, count)), 1, -1):
        q = _repeat_grid(step_beats / n)
        if q is not None:
            return n, step_beats / n, q
    return 1, step_beats, quantization_for(step_beats)


def apart(a: float, b: float, loop: float) -> float:
    """Distance between two positions in a loop, the short way round."""
    d = (a - b) % loop
    return min(d, loop - d)


def steps_in_a_group(step_beats: float) -> int:
    """The steps that make one beat (a bar, for steps of a beat): slices this
    far apart sit at the same place in the rhythm."""
    if step_beats < 1.0:
        return max(2, int(round(1.0 / step_beats)))
    return 4 if step_beats < 2.0 else 2


def draw(length: int, rng) -> List[Tuple[float, float, float]]:
    """One pass's random numbers: for each step whether, how and where."""
    return [(rng.random(), rng.random(), rng.random()) for _ in range(length)]


def vary(pattern: Sequence[int], draws, temperature: float, group: int) -> List[int]:
    """``pattern`` (0-based slices) as one pass plays it at ``temperature``.

    Where: the first step holds longest, then the steps on a beat; the steps
    between beats go first, and the last quarter of the pass sooner than the
    rest, where a fill belongs. How, each a small move from what was drawn:
    the slice just played again, a neighbour's slice, or the slice at the same
    place in another beat. Above halfway any slice may come, more often as it
    rises.
    """
    n = len(pattern)
    if temperature <= 0.0 or n < 2:
        return list(pattern)
    out: List[int] = []
    anywhere = max(0.0, temperature - 0.5) * 2.0
    for i, home in enumerate(pattern):
        if home == REST:  # a rest stays one
            out.append(REST)
            continue
        whether, how, where = draws[i]
        weight = 0.3 if i == 0 else 0.5 if i % group == 0 else 0.75
        if i >= n - max(1, n // 4):
            weight *= 1.33
        if whether >= temperature * weight:
            out.append(home)
            continue
        moves: List[int] = []
        if i > 0:
            moves.append(out[-1])
        moves.append(pattern[i + 1] if i + 1 < n and (where < 0.5 or i == 0) else pattern[i - 1])
        beats = (n - 1) // group
        if beats:
            moves.append((home + group * (1 + int(where * beats))) % n)
        moves = [m for m in moves if m not in (home, REST)]
        if not moves or how < anywhere * 0.5:
            out.append((home + 1 + int(where * (n - 1))) % n)
        else:
            spread = (how - anywhere * 0.5) / (1.0 - anywhere * 0.5)
            out.append(moves[min(len(moves) - 1, int(spread * len(moves)))])
    return out


class SliceState:
    """One Permute's shuffle lane at runtime."""

    __slots__ = ("k", "clip_id", "origin", "loop", "moved", "relaunch", "pattern",
                 "cycle", "draws", "seen", "jump", "now", "wall", "pass_home", "resting", "octave",
                 "rep", "playing", "shuffled")

    def __init__(self) -> None:
        self.k: Optional[int] = None      # the step decided last, counted from song start
        self.rep = 0                      # ... and which of its repeats (0 is the step's own line)
        self.playing = REST               # the slice that step plays, as this pass has it
        self.shuffled = False             # the pass moves the clip at all
        self.pattern: Tuple[int, int, int] = (0, 0, 0)  # step, ticks per step, length (the probe)
        self.cycle: Optional[Tuple[int, int]] = None    # the pass ``draws`` belongs to, and its length
        self.draws: List[Tuple[float, float, float]] = []
        self.now: Optional[float] = None  # song beat and clock at the last tick
        self.wall = 0.0
        self.resting = False              # the step sounding now is off
        self.octave = False               # ... is an octave up
        self.forget()

    def forget(self) -> None:
        """The clip is where Live put it."""
        self.clip_id: Optional[int] = None
        self.origin: Optional[float] = None
        self.loop: Tuple[float, float] = (0.0, 0.0)
        self.moved = False
        self.relaunch = False
        self.seen: Optional[Tuple[float, float]] = None  # song beat, place in the loop: the last read
        self.jump: Optional[Tuple[float, float, float]] = None  # line, place, grid: the last jump asked for
        self.pass_home: Optional[int] = None  # passes of the loop the clip would have made

    def reset(self) -> None:
        self.k = None
        self.rep = 0
        self.playing = REST
        self.shuffled = False
        self.cycle = None
        self.now = None
        self.resting = False
        self.octave = False
        self.forget()


class SliceMixin:
    """``SequencerComponent``'s shuffle lane. Runs on the tick only."""

    def _slice_at(self, inst, step: int, length: int) -> int:
        """The 0-based slice drawn at ``step``, or ``REST``. A value past the
        length (the pattern was shortened) wraps into it."""
        v = inst.values.get(SLICE_STEP_ROLES[step])
        try:
            n = int(round(float(v)))
            return (n - 1) % length if n > 0 else REST
        except (TypeError, ValueError):
            return step

    @staticmethod
    def _ratchet_at(inst, step: int) -> int:
        """How many times ``step`` asks to play its slice (1 is once)."""
        try:
            return max(1, min(MAX_RATCHET, int(round(float(inst.values.get(SLICE_RATCHET_ROLES[step]))))))
        except (TypeError, ValueError):
            return 1

    @staticmethod
    def _slice_temperature(inst) -> float:
        try:
            return max(0.0, min(1.0, float(inst.values.get("sliceTemperature"))))
        except (TypeError, ValueError):
            return 0.0

    def _slices_now(self, inst, k: int, length: int, step_beats: float) -> List[int]:
        """The pattern this pass plays: as drawn, or a variation of it."""
        s = inst.slices
        pattern = [self._slice_at(inst, i, length) for i in range(length)]
        temperature = self._slice_temperature(inst)
        if temperature <= 0.0:
            s.cycle = None
            return pattern
        cycle = (k // length, length)
        if s.cycle != cycle:
            s.cycle, s.draws = cycle, draw(length, self._rng)
        return vary(pattern, s.draws, temperature, steps_in_a_group(step_beats))

    def _tick_slices(self, inst, song_time: float, tempo: float, numer: int) -> None:
        if inst.pad_note is not None:  # a pad has no playback position of its own
            return
        s, cs = inst.slices, inst.clip_state
        per_ms = tempo / 60000.0
        if s.clip_id is not None and (cs is None or cs.clip_id != s.clip_id):
            s.forget()  # another clip plays: nothing of the old one's applies
        self._follow_seek(s, song_time, per_ms)
        if s.moved:
            self._watch_relaunch(inst, s)
            self._count_passes(s, cs, song_time)
        tps = sm.ticks_for_rate_enum(inst.values.get("sliceRate"), numer)
        length = min(SLICE_STEPS, sm.clamp_length(inst.values.get("sliceLength")))
        step_beats = tps / float(sm.TICKS_PER_QUARTER_NOTE)
        self._tick_sound(inst, song_time, tempo, tps, length)
        repeats = [ratchet_grid(step_beats, self._ratchet_at(inst, i)) for i in range(length)]
        # Every jump is asked for within the finest grid in use, so the one
        # before it has always landed (ratchets, ADR-573).
        lead = min(LEAD_MS * per_ms, min(r[1] for r in repeats) * MAX_LEAD_SHARE)
        ahead = song_time + lead
        k = int(math.floor(ahead / step_beats))
        step = k % length
        count, apart_beats, grid = repeats[step]
        rep = min(count - 1, int(math.floor((ahead - k * step_beats) / apart_beats + 1e-9)))
        if k == s.k and rep == s.rep:
            return
        s.rep = rep
        if k != s.k:
            s.k = k
            s.pattern = (step, tps, length)
            pattern = self._slices_now(inst, k, length, step_beats)
            s.playing = pattern[step]
            s.shuffled = any(v not in (i, REST) for i, v in enumerate(pattern)) or any(
                r[0] > 1 and v != REST for r, v in zip(repeats, pattern))
            self._safe_emit(V3_PERMUTE_STEP_ADDRESS, (inst.device_path, KIND_SLICE, step, pattern[step]))
        if cs is None or s.playing == REST or not (s.moved or s.shuffled):
            return
        line = k * step_beats + rep * apart_beats
        if line - song_time < MIN_NOTICE_MS * per_ms:
            self._counters["slice_skips"] += 1
            return
        if rep:
            self._counters["slice_repeats"] += 1
        else:
            grid = quantization_for(step_beats)
        shift = (s.playing - step) * step_beats - rep * apart_beats
        try:
            self._play_slice(inst, s, cs, song_time, line, shift, s.shuffled, grid, numer)
        except LOM_ERRORS as e:
            self._warn_once(inst.device_path, "slices", "slice jump raised: %s: %s" % (type(e).__name__, e))

    def _tick_sound(self, inst, song_time: float, tempo: float, tps: float, length: int) -> None:
        """Silence the track while the step sounding is off, and put it an
        octave up while that step is.

        Both take the mute and pitch lanes' lead (a 1/32), so an octave step
        and a pitch step on one line switch together. Only a rest on an audio
        clip takes less, one tick: its gain acts at once, and any earlier the
        end of the rest would let the clip be heard before its jump."""
        s = inst.slices
        lane = self._lead(tempo, tps)

        def step_at(lead: float) -> int:
            return int(math.floor((song_time * sm.TICKS_PER_QUARTER_NOTE + lead) / tps)) % length

        audio = inst.clip_state is not None and inst.clip_state.is_audio
        tick = self._interval_ema * tempo / 60.0 * sm.TICKS_PER_QUARTER_NOTE
        resting = self._slice_at(inst, step_at(min(tick, lane) if audio else lane), length) == REST
        if resting != s.resting:
            s.resting = resting
            self._sync_silence(inst)
        step = step_at(lane)
        octave = (
            self._slice_at(inst, step, length) != REST
            and float(inst.values.get(SLICE_OCTAVE_ROLES[step]) or 0.0) >= 0.5
        )
        if octave != s.octave:
            s.octave = octave
            self._sync_pitch(inst)

    def _play_slice(self, inst, s, cs, song_time, line, shift, shuffled, grid, numer) -> None:
        clip = cs.clip
        unwarped = cs.is_audio and not bool(clip.warping)
        if not bool(clip.looping) or bool(clip.is_recording) or unwarped:
            if unwarped:
                self._warn_once(inst.device_path, "slices_unwarped", "the clip is not warped; nothing to shuffle by")
            if s.moved:
                self._send_home(s, clip, song_time)
                s.forget()
            return
        if cs.is_audio and not bool(clip.ram_mode):
            clip.ram_mode = True
        start, end = float(clip.loop_start), float(clip.loop_end)
        loop = end - start
        if loop <= 0:
            return
        s.clip_id = cs.clip_id
        pos = float(clip.playing_position)
        if not start - SAME_PLACE_BEATS <= pos < end + SAME_PLACE_BEATS:
            return  # playing a lead-in before the loop
        place = (pos - start) % loop
        if s.moved and s.loop == (start, loop) and self._was_moved(s, song_time, place, loop):
            self._counters["slice_relaunches"] += 1
            s.forget()
            s.clip_id = cs.clip_id
        if not s.moved or s.origin is None:
            s.origin = self._snap(song_time - place)
        elif s.loop != (start, loop):
            # The loop was edited while the lane holds the clip away from
            # home: home keeps the place it had, counted from the new loop.
            old_start, old_loop = s.loop
            home = old_start + (song_time - s.origin) % old_loop
            if start <= home < end:
                s.origin = self._snap(song_time - (home - start))
            s.jump = None
        s.loop = (start, loop)
        s.seen = (song_time, place)
        wanted = (line - s.origin + shift) % loop
        if loop - wanted < 1e-3:
            wanted = 0.0
        due = (place + line - song_time) % loop
        if apart(wanted, due, loop) > SAME_PLACE_BEATS:
            if s.relaunch and self._on_launch_line(clip, line, numer):
                return  # the clip starts again on this line
            self._jump_clip(clip, start + wanted, grid)
            self._counters["slice_jumps"] += 1
            s.moved = True
            s.jump = (line, wanted, _LAUNCH_BEATS[grid])
        elif not shuffled and apart(wanted, (line - s.origin) % loop, loop) <= SAME_PLACE_BEATS:
            s.moved = False  # home, and staying there

    @staticmethod
    def _was_moved(s, song_time: float, place: float, loop: float) -> bool:
        """Whether the clip is somewhere neither playing on from the last read
        nor the last jump (on its line, or a grid step either side) explains."""
        if s.seen is None:
            return False
        expected = [s.seen[1] + song_time - s.seen[0]]
        if s.jump is not None:
            line, at, grid = s.jump
            expected += [at + song_time - (line + late * grid) for late in (-1, 0, 1)]
        return all(apart(place, e, loop) > MOVED_BEATS for e in expected)

    def _follow_seek(self, s, song_time: float, per_ms: float) -> None:
        """The song position was moved while playing (a click on the timeline,
        the Arrangement loop): the clips play on, so every beat the lane
        remembers moves by the same amount."""
        wall = self._clock()
        if s.now is not None:
            by = song_time - s.now - (wall - s.wall) * 1000.0 * per_ms
            if abs(by) > SEEK_BEATS:
                if s.origin is not None:
                    s.origin = self._snap(s.origin + by)
                if s.seen is not None:
                    s.seen = (s.seen[0] + by, s.seen[1])
                if s.jump is not None:
                    s.jump = (s.jump[0] + by, s.jump[1], s.jump[2])
        s.now, s.wall = song_time, wall

    @staticmethod
    def _count_passes(s, cs, song_time: float) -> None:
        """Temperature re-rolls a clip's notes once a pass, on the clip's
        ``loop_jump``. A clip this lane moves no longer passes its loop end
        once a pass, so the passes it would have made are counted here
        (``sequencer_temperature`` leaves the event alone meanwhile)."""
        if cs is None or s.origin is None or s.loop[1] <= 0:
            return
        passes = int(math.floor((song_time - s.origin) / s.loop[1]))
        if s.pass_home is not None and passes != s.pass_home and cs.base_model is not None:
            cs.temp_variation_pending = True
        s.pass_home = passes

    def _on_launch_line(self, clip, line: float, numer: int) -> bool:
        """Whether a launch now waiting would start the clip on ``line``."""
        try:
            own = int(clip.launch_quantization)  # 0 is Global, then one past Song's numbers
            q = own - 1 if own > 0 else int(self._song.clip_trigger_quantization)
            bar = numer * 4.0 / float(self._song.signature_denominator)
        except LOM_ERRORS + (ValueError, ZeroDivisionError):
            return True
        beats = _LAUNCH_BARS[q] * bar if q in _LAUNCH_BARS else _LAUNCH_BEATS.get(q)
        return beats is not None and apart(line, 0.0, beats) < 1e-3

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

    def _send_home(self, s, clip, song_time: float) -> None:
        """The lane's last jump: to where the clip would be. Live lands it on
        the NEXT line of the grid asked for, whatever the notice, so the grid
        is the finest whose next line leaves enough."""
        start, loop = s.loop
        if s.origin is None or loop <= 0:
            return
        notice = HOME_NOTICE_MS * self._read_tempo() / 60000.0
        lines = [((math.floor(song_time / beats) + 1) * beats, number) for beats, number in _GRIDS]
        line, number = next((l for l in lines if l[0] - song_time >= notice), lines[-1])
        self._jump_clip(clip, start + (line - s.origin) % loop, number)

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
            if s.moved and cs is not None and cs.clip_id == s.clip_id and self._read_is_playing():
                now = self._read_song_time()
                if now is not None:
                    self._send_home(s, cs.clip, now)
        except LOM_ERRORS as e:
            self._warn_once(inst.device_path, "slices_home", "%s: sending the clip home raised: %s" % (reason, e))
        s.reset()
