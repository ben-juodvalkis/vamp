"""AudioInputsComponent — Live's input names, read off an audio track."""

from components.AudioInputsComponent import (
    V3_AUDIO_INPUTS_REPLY_ADDRESS,
    AudioInputsComponent,
)


class Named:
    def __init__(self, display_name):
        self.display_name = display_name


class Track:
    def __init__(self, routing="Ext. In", channels=(), audio=True, group=False):
        self.is_foldable = group
        self.has_audio_input = audio
        self.input_routing_type = Named(routing)
        self.available_input_routing_channels = [Named(c) for c in channels]


class Broken:
    is_foldable = False

    @property
    def has_audio_input(self):
        raise RuntimeError("gone")


class Song:
    def __init__(self, *tracks):
        self.tracks = list(tracks)


def ask(*tracks):
    emits = []
    comp = AudioInputsComponent(Song(*tracks), lambda a, p: emits.append((a, p)))
    comp.handle_list(["r1"])
    return emits


def test_answers_the_names_of_the_first_track_on_the_outside_inputs():
    midi = Track(audio=False)
    group = Track(channels=["group"], group=True)
    resampling = Track(routing="Resampling", channels=["Post FX"])
    audio = Track(channels=["1/2", "11/12 Guitar Mic", "1"])
    assert ask(midi, group, Broken(), resampling, audio) == [
        (V3_AUDIO_INPUTS_REPLY_ADDRESS, ("r1", "1/2", "11/12 Guitar Mic", "1"))
    ]


def test_a_set_without_such_a_track_answers_no_names():
    assert ask(Track(audio=False)) == [(V3_AUDIO_INPUTS_REPLY_ADDRESS, ("r1",))]


def test_silent_after_disconnect():
    emits = []
    comp = AudioInputsComponent(Song(Track(channels=["1"])), lambda a, p: emits.append((a, p)))
    comp.disconnect()
    comp.handle_list(["r1"])
    assert emits == []
