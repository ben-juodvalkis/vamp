"""The shuffle lane (ADR-567) against a clip that plays, loops and takes a
quantized scrub the way Live's was measured to: the jump lands on the next
line of the launch quantization read at the call, one pending at a time."""

from __future__ import annotations

import math
import random

import pytest

from components.sequencer_slices import KIND_SLICE, draw, ratchet_grid, vary
from test_sequencer_component import FakeClip, FakeNote, FakeSlot, FakeSong, FakeTrack, build, thin_permute

GRID = {4: 4.0, 7: 1.0, 8: 2 / 3.0, 9: 0.5, 10: 1 / 3.0, 11: 0.25, 12: 1 / 6.0, 13: 0.125}
BAR = 4


class LoopingClip(FakeClip):
    def __init__(self, song, length=4.0, start=0.0, launched=0.0, is_midi=True):
        super().__init__(is_midi=is_midi)
        self.song, self.launched = song, launched
        self.loop_start, self.loop_end = start, start + length
        self.looping, self.warping, self.is_recording, self.ram_mode = True, True, False, False
        self.shift = 0.0
        self.pending = None
        self.scrubs = []

    @property
    def playing_position(self):
        loop = self.loop_end - self.loop_start
        return self.loop_start + (self.song.current_song_time - self.launched + self.shift) % loop

    def scrub(self, position):
        grid = GRID[self.song.clip_trigger_quantization]
        now = self.song.current_song_time
        line = math.floor(now / grid + 1) * grid
        self.pending = (line, position)
        self.scrubs.append((line, position))

    def stop_scrub(self):
        pass

    def land(self):
        if self.pending and self.song.current_song_time >= self.pending[0]:
            line, position = self.pending
            self.shift = position - self.loop_start - (line - self.launched)
            self.pending = None


def rig(slices=None, length=8, rate=6, tempo=120.0, **clip):
    values = {"Slice %d" % (i + 1): float(v) for i, v in enumerate(slices or range(1, 17))}
    for i in range(len(slices or range(16)), 16):
        values["Slice %d" % (i + 1)] = float(i + 1)
    dev = thin_permute(dict(values, **{"Slice Length": length, "Slice Rate": rate}))
    song = FakeSong(tempo=tempo)
    song.clip_trigger_quantization, song.signature_denominator = BAR, 4
    c = LoopingClip(song, **clip)
    c.launch_quantization = 0  # Global
    track = FakeTrack([dev], [FakeSlot(c)], playing_slot_index=0)
    track.fired_slot_index = -1
    song.tracks = [track]
    comp, rec, _clock = build(song)
    return song, comp, c, track, dev, rec


def run(song, comp, clip, start, end):
    """Play ``start`` → ``end`` in 11 ms ticks; what the clip played at the
    middle of each 1/16, as 1/16s into its loop."""
    song.is_playing = True
    heard, t, dt = [], start, 0.011 * song.tempo / 60.0
    while t < end:
        prev, song.current_song_time = song.current_song_time, t
        clip.land()
        comp.tick()
        mid = math.floor(t * 4) / 4 + 0.125
        if prev < mid <= t:
            heard.append(int((clip.playing_position - clip.loop_start) * 4))
        t += dt
    return heard


def test_untouched_steps_never_touch_the_clip():
    song, comp, clip, *_ = rig()
    run(song, comp, clip, 0.0, 8.0)
    assert clip.scrubs == []


def test_each_step_plays_its_slice_on_the_line():
    # 1/8 steps, reversed; the first pass starts on the clip's own step 1.
    song, comp, clip, *_ = rig([8, 7, 6, 5, 4, 3, 2, 1])
    heard = run(song, comp, clip, 0.0, 8.0)
    assert heard[16:] == [14, 15, 12, 13, 10, 11, 8, 9, 6, 7, 4, 5, 2, 3, 0, 1]
    assert all(line * 2 == int(line * 2) for line, _ in clip.scrubs)


def test_one_sixteenth_steps_take_a_jump_every_step():
    pattern = [1, 5, 1, 5, 9, 9, 9, 9, 13, 1, 2, 3, 4, 4, 4, 4]
    song, comp, clip, *_ = rig(pattern, length=16, rate=7)
    assert run(song, comp, clip, 0.0, 8.0)[16:] == [p - 1 for p in pattern]


@pytest.mark.parametrize("tempo", [60.0, 174.0, 220.0])
def test_tempo_does_not_move_a_landing(tempo):
    pattern = [4, 3, 2, 1] * 4
    song, comp, clip, *_ = rig(pattern, length=16, rate=7, tempo=tempo)
    assert run(song, comp, clip, 0.0, 8.0)[16:] == [p - 1 for p in pattern]


def test_steps_that_play_straight_on_need_no_jump():
    song, comp, clip, *_ = rig([5, 6, 7, 8, 1, 2, 3, 4])
    run(song, comp, clip, 0.0, 8.0)
    # Beat 2 plays the first half early; from then on the halves only swap
    # places, which one jump per half does.
    assert len(clip.scrubs) <= 4


def test_a_long_clip_is_shuffled_stretch_by_stretch():
    # A one-bar pattern on a two-bar clip: each bar's halves swap in place.
    song, comp, clip, *_ = rig([5, 6, 7, 8, 1, 2, 3, 4], length=8, rate=6, launched=0.0)
    clip.loop_end = 8.0
    heard = run(song, comp, clip, 0.0, 16.0)
    assert heard[32:] == [(b * 16) + x for b in (0, 1) for x in (list(range(8, 16)) + list(range(0, 8)))]


def test_a_clip_launched_off_the_songs_phase_keeps_its_own():
    song, comp, clip, *_ = rig([2, 1, 4, 3, 6, 5, 8, 7], length=8, rate=6, launched=1.0, start=4.0)
    heard = run(song, comp, clip, 4.0, 12.0)[16:]
    natural = [(i - 4) % 16 for i in range(16)]
    want = [natural[i // 4 * 4 + (i + 2) % 4] for i in range(16)]
    assert heard == want


def test_clearing_the_pattern_sends_the_clip_home():
    song, comp, clip, _t, dev, _ = rig([8, 7, 6, 5, 4, 3, 2, 1])
    run(song, comp, clip, 0.0, 6.0)
    for i in range(8):
        dev.param("Slice %d" % (i + 1)).value = float(i + 1)
    comp.rescan()
    assert run(song, comp, clip, 6.0, 12.0)[8:] == list(range(16))
    n = len(clip.scrubs)
    run(song, comp, clip, 12.0, 16.0)
    assert len(clip.scrubs) == n


def test_the_launch_quantization_goes_back_and_the_ui_is_not_told():
    song, comp, clip, *_ = rig([2, 1])
    held = []
    comp._quantization_hold = held.append
    run(song, comp, clip, 0.0, 4.0)
    assert clip.scrubs and song.clip_trigger_quantization == BAR
    assert held == [True, False] * len(clip.scrubs)


def test_the_launch_quantization_goes_back_when_the_jump_raises():
    song, comp, clip, *_ = rig([2, 1])
    clip.scrub = lambda position: (_ for _ in ()).throw(RuntimeError("gone"))
    run(song, comp, clip, 0.0, 4.0)
    assert song.clip_trigger_quantization == BAR


def test_an_audio_clip_is_loaded_into_ram_only_once_it_is_shuffled():
    song, comp, clip, *_ = rig(is_midi=False)
    run(song, comp, clip, 0.0, 4.0)
    assert clip.ram_mode is False
    song, comp, clip, *_ = rig([2, 1], is_midi=False)
    run(song, comp, clip, 0.0, 4.0)
    assert clip.ram_mode is True and clip.scrubs


@pytest.mark.parametrize("attr,value", [("looping", False), ("warping", False), ("is_recording", True)])
def test_a_clip_it_cannot_shuffle_is_left_alone(attr, value):
    song, comp, clip, *_ = rig([2, 1], is_midi=False)
    setattr(clip, attr, value)
    run(song, comp, clip, 0.0, 4.0)
    assert clip.scrubs == [] and clip.ram_mode is False


def test_a_relaunched_clip_starts_from_its_new_place():
    song, comp, clip, track, *_ = rig([8, 7, 6, 5, 4, 3, 2, 1])
    run(song, comp, clip, 0.0, 5.0)
    track.fired_slot_index = 0
    run(song, comp, clip, 5.0, 6.0)
    clip.launched, clip.shift, clip.pending = 6.0, 0.0, None
    track.fired_slot_index = -1
    run(song, comp, clip, 6.0, 8.0)
    natural = [(i - 8) % 16 for i in range(16)]
    want = [(natural[i] + ([14, 14, 10, 10, 6, 6, 2, 2, -2, -2, -6, -6, -10, -10, -14, -14][i])) % 16 for i in range(16)]
    assert run(song, comp, clip, 8.0, 12.0) == want


def test_deleting_the_device_sends_the_clip_home():
    song, comp, clip, track, *_ = rig([8, 7, 6, 5, 4, 3, 2, 1])
    run(song, comp, clip, 0.0, 5.0)
    track.devices = []
    comp.rescan()
    assert run(song, comp, clip, 5.0, 12.0)[-16:] == list(range(16))


def test_the_step_is_reported_and_goes_idle_on_stop():
    song, comp, clip, _t, _d, rec = rig()
    run(song, comp, clip, 0.0, 4.0)
    assert [a[2] for a in rec.steps(KIND_SLICE)] == [0, 1, 2, 3, 4, 5, 6, 7, 0]
    song.is_playing = False
    comp.tick()
    assert rec.steps(KIND_SLICE)[-1][2] == -1


# --- letting go, launching, seeking ------------------------------------------

REVERSED = [8, 7, 6, 5, 4, 3, 2, 1]
REVERSED_16THS = [14, 15, 12, 13, 10, 11, 8, 9, 6, 7, 4, 5, 2, 3, 0, 1]


@pytest.mark.parametrize("tempo", [100.0, 120.0, 200.0])
def test_deleting_the_device_at_any_moment_lands_the_clip_home(tempo):
    for i in range(20):
        song, comp, clip, track, *_ = rig(REVERSED, tempo=tempo)
        run(song, comp, clip, 0.0, 5.0 + i * 0.05)
        track.devices = []
        comp.rescan()
        run(song, comp, clip, song.current_song_time, 10.0)
        assert clip.shift % 4.0 == pytest.approx(0.0, abs=1e-6), i


def test_no_jump_is_asked_for_on_the_line_a_launch_waits_for():
    song, comp, clip, track, *_ = rig(REVERSED)
    run(song, comp, clip, 0.0, 5.0)
    track.fired_slot_index = 0
    run(song, comp, clip, 5.0, 8.0)
    assert clip.pending is None and clip.scrubs[-1][0] == 7.5  # the others went on
    clip.launched, clip.shift = 8.0, 0.0
    track.fired_slot_index = -1
    assert run(song, comp, clip, 8.0, 16.0)[16:] == REVERSED_16THS


def test_a_launch_never_seen_waiting_is_noticed_by_where_the_clip_is():
    song, comp, clip, *_ = rig(REVERSED)
    run(song, comp, clip, 0.0, 5.5)
    clip.launched, clip.shift, clip.pending = 5.5, 0.0, None
    run(song, comp, clip, 5.5, 12.0)
    s = comp.stats()["instances"][0]["slices"]
    assert s["origin"] % 4.0 == 1.5


def test_a_moved_song_position_takes_home_along():
    song, comp, clip, *_ = rig(REVERSED)
    run(song, comp, clip, 0.0, 5.7)  # the last jump has landed, the next is not asked for
    clip.launched += 3.0  # the clip plays on while the song position jumps
    run(song, comp, clip, 8.7, 12.0)
    assert comp.stats()["instances"][0]["slices"]["origin"] % 4.0 == 3.0


def test_another_clip_is_never_sent_home_for_the_last():
    song, comp, clip, track, *_ = rig(REVERSED)
    run(song, comp, clip, 0.0, 5.0)
    shot = LoopingClip(song, length=16.0, launched=5.0)
    shot.looping = False
    track.clip_slots.append(FakeSlot(shot))
    track.playing_slot_index = 1
    run(song, comp, shot, 5.0, 8.0)
    track.devices = []
    comp.rescan()
    run(song, comp, shot, 8.0, 9.0)
    assert shot.scrubs == []


def test_a_clip_it_can_no_longer_shuffle_goes_home_first():
    song, comp, clip, *_ = rig(REVERSED)
    run(song, comp, clip, 0.0, 5.0)
    clip.looping = False
    run(song, comp, clip, 5.0, 7.0)
    assert clip.shift % 4.0 == pytest.approx(0.0, abs=1e-6)
    n = len(clip.scrubs)
    run(song, comp, clip, 7.0, 12.0)
    assert len(clip.scrubs) == n


def test_the_notes_temperature_rolls_once_a_pass_however_the_clip_jumps():
    song, comp, clip, *_ = rig(REVERSED)
    run(song, comp, clip, 0.0, 5.0)
    inst = next(iter(comp._instances.values()))
    cs = inst.clip_state
    cs.base_model = {}
    n = []

    def service(i):
        if cs.temp_variation_pending:
            cs.temp_variation_pending = False
            n.append(song.current_song_time)

    comp._service_temperature = service
    run(song, comp, clip, 5.0, 17.0)
    assert [round(t) for t in n] == [8, 12, 16]
    cs.base_model = None


# --- Temperature (ADR-568) ----------------------------------------------------

DRAWN = [0, 1, 4, 3, 4, 1, 6, 7]


def test_no_temperature_is_the_pattern_as_drawn():
    assert vary(DRAWN, draw(8, random.Random(1)), 0.0, 2) == DRAWN


def test_more_temperature_moves_more_steps_and_keeps_the_ones_moved():
    rng = random.Random(3)
    moved = {t: 0 for t in (0.1, 0.4, 0.7, 1.0)}
    for _ in range(200):
        draws, before = draw(8, rng), set()
        for t in moved:
            out = vary(DRAWN, draws, t, 2)
            assert all(0 <= v < 8 for v in out)
            now = {i for i, v in enumerate(out) if v != DRAWN[i]}
            assert before <= now
            moved[t] += len(now)
            before = now
    counts = list(moved.values())
    assert counts == sorted(counts) and counts[0] < 200 * 8 * 0.15 and counts[-1] > 200 * 8 * 0.6


def test_the_first_step_holds_and_the_last_quarter_goes_first():
    rng, hits = random.Random(5), [0] * 16
    plain = list(range(16))
    for _ in range(600):
        for i, v in enumerate(vary(plain, draw(16, rng), 0.5, 4)):
            hits[i] += v != i
    assert hits[0] == min(hits)
    assert hits[0] < hits[4] < hits[5] < hits[13]


def test_turning_temperature_up_shuffles_and_back_to_0_returns_the_drawn_pattern():
    song, comp, clip, _t, dev, rec = rig(REVERSED)
    run(song, comp, clip, 0.0, 4.0)
    dev.param("Slice Temperature").value = 1.0
    comp.rescan()
    passes = [tuple(run(song, comp, clip, b, b + 4.0)) for b in (4.0, 8.0, 12.0, 16.0)]
    assert len(set(passes)) > 2 and all(p != tuple(REVERSED_16THS) for p in passes)
    assert [dev.param("Slice %d" % (i + 1)).value for i in range(8)] == REVERSED
    dev.param("Slice Temperature").value = 0.0
    comp.rescan()
    assert run(song, comp, clip, 20.0, 28.0)[16:] == REVERSED_16THS


def test_an_undrawn_pattern_varies_too_and_goes_home_at_0():
    song, comp, clip, _t, dev, rec = rig()
    dev.param("Slice Temperature").value = 0.8
    comp.rescan()
    run(song, comp, clip, 0.0, 8.0)
    assert clip.scrubs
    dev.param("Slice Temperature").value = 0.0
    comp.rescan()
    assert run(song, comp, clip, 8.0, 16.0)[16:] == list(range(16))


def test_the_slice_played_is_reported_with_the_step():
    song, comp, clip, _t, _d, rec = rig(REVERSED)
    run(song, comp, clip, 0.0, 4.0)
    sent = [a for a in rec.steps(KIND_SLICE)]
    assert [(a[2], a[3]) for a in sent[:3]] == [(0, 7), (1, 6), (2, 5)]


# --- Rests (ADR-569) ----------------------------------------------------------


def gains(song, comp, clip, start, end):
    """(beat, gain) each time the gain changed."""
    out, t = [], start
    while t < end:
        run(song, comp, clip, t, t + 0.01)
        if not out or out[-1][1] != clip.gain:
            out.append((t, clip.gain))
        t += 0.022
    return out


def test_a_step_that_is_off_is_silent_and_the_rest_play_their_slices():
    song, comp, clip, *_ = rig([8, 7, 0, 5, 4, 3, 2, 1], is_midi=False)
    clip.gain = 0.7
    heard = run(song, comp, clip, 0.0, 8.0)[16:]
    assert heard[:4] + heard[6:] == REVERSED_16THS[:4] + REVERSED_16THS[6:]
    changes = gains(song, comp, clip, 8.0, 12.0)
    assert [g for _, g in changes] == [0.7, 0.0, 0.7]
    assert changes[1][0] == pytest.approx(9.0, abs=0.06) and changes[2][0] == pytest.approx(9.5, abs=0.06)


def test_a_rest_alone_moves_nothing():
    song, comp, clip, *_ = rig([1, 0, 3, 4, 5, 6, 7, 8], is_midi=False)
    run(song, comp, clip, 0.0, 8.0)
    assert clip.scrubs == []


def test_a_rest_and_a_mute_step_do_not_undo_each_other():
    song, comp, clip, _t, dev, _r = rig([1, 0, 3, 4, 5, 6, 7, 8], is_midi=False)
    clip.gain = 0.7
    for name, v in (("Mute Rate", 5.0), ("Mute Length", 4.0), ("Mute 1", 0.0)):
        dev.param(name).value = v
    comp.rescan()
    # The mute step holds beat 0-1, the rest 0.5-1: silent for the whole beat.
    changes = gains(song, comp, clip, 4.0, 8.0)
    assert [g for _, g in changes] == [0.0, 0.7]
    assert changes[1][0] == pytest.approx(5.0, abs=0.1)


def test_stopping_in_a_rest_gives_the_gain_back():
    song, comp, clip, *_ = rig([0] * 8, is_midi=False)
    clip.gain = 0.7
    run(song, comp, clip, 0.0, 2.0)
    assert clip.gain == 0.0
    song.is_playing = False
    comp.tick()
    assert clip.gain == 0.7


def test_temperature_leaves_rests_alone():
    rng = random.Random(2)
    for _ in range(200):
        out = vary([0, -1, 2, 3, -1, 5, 6, 7], draw(8, rng), 1.0, 2)
        assert [i for i, v in enumerate(out) if v == -1] == [1, 4]


# --- Octaves (ADR-570) --------------------------------------------------------


def coarse(song, comp, clip, start, end):
    out, t = [], start
    while t < end:
        run(song, comp, clip, t, t + 0.01)
        if not out or out[-1][1] != clip.pitch_coarse:
            out.append((t, clip.pitch_coarse))
        t += 0.022
    return out


def octave_rig(slices, steps, **values):
    song, comp, clip, track, dev, rec = rig(slices, is_midi=False)
    comp._lookahead = True  # as on the rig
    clip.pitch_coarse = 2
    for i in steps:
        dev.param("Slice Octave %d" % i).value = 1.0
    for name, v in values.items():
        dev.param(name.replace("_", " ")).value = v
    comp.rescan()
    return song, comp, clip


def test_an_octave_step_plays_up_without_moving_the_clip():
    song, comp, clip = octave_rig([1, 2, 3, 4, 5, 6, 7, 8], [3])
    changes = coarse(song, comp, clip, 4.0, 8.0)
    assert [p for _, p in changes] == [2, 14, 2]
    # A 1/32 early, as the pitch lane is.
    assert changes[1][0] == pytest.approx(4.875, abs=0.03) and changes[2][0] == pytest.approx(5.375, abs=0.03)
    assert clip.scrubs == []


def test_an_octave_belongs_to_the_step_and_a_rest_has_none():
    song, comp, clip = octave_rig([8, 7, 0, 5, 4, 3, 2, 1], [1, 3])
    # Step 1 is up; step 3 is too, but off, so it changes nothing.
    assert [p for _, p in coarse(song, comp, clip, 4.1, 7.8)] == [14, 2]


def test_an_octave_step_over_a_pitch_step_is_two_octaves():
    # The pitch step holds beat 0-1 of each bar, the octave step 0.5-1.
    song, comp, clip = octave_rig([1, 2, 3, 4, 5, 6, 7, 8], [2], Pitch_Rate=5.0, Pitch_Length=4.0, Pitch_1=1.0)
    assert [p for _, p in coarse(song, comp, clip, 4.0, 7.5)] == [14, 26, 2]


def test_two_octaves_on_notes_come_back_exactly_and_never_through_none():
    song, comp, clip, _t, dev, _r = rig()
    clip.notes = {1: FakeNote(1, 60), 2: FakeNote(2, 110)}  # the second has room for 17
    seen = []
    for name in ("Slice Octave 2", "Pitch 1"):
        dev.param(name).value = 1.0
    dev.param("Pitch Rate").value, dev.param("Pitch Length").value = 5.0, 4.0
    comp.rescan()
    t = 4.0
    while t < 7.5:
        run(song, comp, clip, t, t + 0.01)
        now = (clip.notes[1].pitch, clip.notes[2].pitch)
        if not seen or seen[-1] != now:
            seen.append(now)
        t += 0.022
    assert seen == [(72, 122), (84, 127), (60, 110)]

def test_stopping_on_an_octave_step_gives_the_pitch_back():
    song, comp, clip = octave_rig([1, 2, 3, 4, 5, 6, 7, 8], range(1, 9))
    run(song, comp, clip, 0.0, 2.0)
    assert clip.pitch_coarse == 14
    song.is_playing = False
    comp.tick()
    assert clip.pitch_coarse == 2


@pytest.mark.parametrize("tempo", [70.0, 120.0, 180.0])
def test_an_octave_step_switches_on_audio_when_a_pitch_step_does(tempo):
    def switches(lane):
        song, comp, clip, _t, dev, _r = rig(is_midi=False, tempo=tempo)
        clip.pitch_coarse = 0
        dev.param("%s 2" % lane).value = 1.0
        dev.param("Pitch Rate").value = 6.0
        comp.rescan()
        # Timed as a live engine is: with the lookahead the rig helper turns off.
        comp._lookahead = True
        return coarse(song, comp, clip, 4.0, 7.0)

    assert switches("Slice Octave") == switches("Pitch")
    assert len(switches("Pitch")) == 3


# --- ratchets (ADR-573) -------------------------------------------------------


def ratchet_rig(slices, ratchets, **kw):
    song, comp, clip, track, dev, rec = rig(slices, **kw)
    for step, n in ratchets.items():
        dev.param("Slice Ratchet %d" % step).value = float(n)
    comp.rescan()
    return song, comp, clip


def listen(song, comp, clip, start, end, per_beat):
    """As ``run``, sampled ``per_beat`` times a beat, in those units."""
    song.is_playing = True
    heard, t, dt = [], start, 0.011 * song.tempo / 60.0
    while t < end:
        prev, song.current_song_time = song.current_song_time, t
        clip.land()
        comp.tick()
        mid = (math.floor(t * per_beat) + 0.5) / per_beat
        if prev < mid <= t:
            heard.append(int(round((clip.playing_position - clip.loop_start) * per_beat - 0.5)))
        t += dt
    return heard


def test_how_many_repeats_live_has_lines_for():
    assert ratchet_grid(0.5, 1) == (1, 0.5, 9)
    assert ratchet_grid(0.5, 2) == (2, 0.25, 11)
    assert ratchet_grid(0.5, 3) == (3, 0.5 / 3, 12)
    assert ratchet_grid(0.5, 4) == (4, 0.125, 13)
    # A 1/16 step has no 1/48 or 1/64 line: twice at most.
    assert ratchet_grid(0.25, 4)[:2] == (2, 0.125)
    assert ratchet_grid(0.25, 3)[:2] == (2, 0.125)
    assert ratchet_grid(1.0, 3) == (3, 1 / 3.0, 10)
    assert ratchet_grid(4.0, 2) == (2, 2.0, 7)


@pytest.mark.parametrize("tempo", [90.0, 120.0, 174.0])
def test_a_ratchet_plays_the_steps_slice_again_on_its_lines(tempo):
    # 1/8 steps as the clip is; step 3 twice, step 6 four times.
    song, comp, clip = ratchet_rig(None, {3: 2, 6: 4}, tempo=tempo)
    heard = listen(song, comp, clip, 0.0, 8.0, 8)[32:]
    natural = list(range(32))
    want = natural[:]
    want[8:12] = [8, 9, 8, 9]        # step 3: 1/16, twice
    want[20:24] = [20, 20, 20, 20]   # step 6: 1/32, four times
    want[40:44] = [8, 9, 8, 9]
    want[52:56] = [20, 20, 20, 20]
    assert heard == want[:len(heard)] and len(heard) == 32
    assert all(abs(line * 8 - round(line * 8)) < 1e-9 for line, _ in clip.scrubs)


def test_a_ratchet_follows_the_slice_the_step_plays():
    # Step 2 plays slice 7, three times on the 1/16 triplet lines.
    song, comp, clip = ratchet_rig([1, 7, 3, 4, 5, 6, 7, 8], {2: 3})
    listen(song, comp, clip, 0.0, 8.0, 8)
    reps = [(line, pos) for line, pos in clip.scrubs if line >= 4.0]
    bar = [(round(l - 4.0, 6), p) for l, p in reps if l < 8.0]
    assert bar[:3] == [(0.5, 3.0), (round(0.5 + 1 / 6.0, 6), 3.0), (round(0.5 + 2 / 6.0, 6), 3.0)]
    # Step 3 plays on from its own place again.
    assert bar[3] == (1.0, 1.0)


def test_a_step_that_is_off_makes_no_repeats():
    song, comp, clip = ratchet_rig([1, 2, 0, 4, 5, 6, 7, 8], {3: 4})
    listen(song, comp, clip, 0.0, 8.0, 8)
    assert clip.scrubs == []


def test_a_ratchet_alone_shuffles_and_clearing_it_goes_home():
    song, comp, clip, _t, dev, _ = rig()
    dev.param("Slice Ratchet 1").value = 2.0
    comp.rescan()
    listen(song, comp, clip, 0.0, 4.0, 8)
    assert clip.scrubs
    dev.param("Slice Ratchet 1").value = 1.0
    comp.rescan()
    heard = listen(song, comp, clip, 4.0, 12.0, 8)
    assert heard[-32:] == list(range(32))
