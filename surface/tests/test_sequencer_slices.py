"""The shuffle lane (ADR-567) against a clip that plays, loops and takes a
quantized scrub the way Live's was measured to: the jump lands on the next
line of the launch quantization read at the call, one pending at a time."""

from __future__ import annotations

import math

import pytest

from components.sequencer_slices import KIND_SLICE
from test_sequencer_component import FakeClip, FakeSlot, FakeSong, FakeTrack, build, thin_permute

GRID = {4: 4.0, 7: 1.0, 9: 0.5, 11: 0.25}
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
    song.clip_trigger_quantization = BAR
    c = LoopingClip(song, **clip)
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
