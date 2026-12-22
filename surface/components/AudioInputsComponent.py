"""AudioInputsComponent — the names of Live's audio inputs.

    /looping/v3/session/audio_inputs        [request_id]
    /looping/v3/session/audio_inputs/reply  [request_id, name, name, …]

For Settings' menus that give the sidebar's Guitar, Bass and Mic each an
input (ADR-578). The names are Live's own (``1/2``, ``11/12 Guitar Mic``),
which is what ``/looping/v3/track/input_routing_channel`` takes back.

Live has no list of inputs on the song: an audio track has one, and it is the
interface's inputs only while the track records from outside Live ("Ext. In").
So the first such track answers, and a set without one answers no names.
"""
from __future__ import annotations

import logging
from typing import Callable, List

from ._common import LOM_ERRORS as _LOM_ERRORS, coerce_str

logger = logging.getLogger("looping")

V3_AUDIO_INPUTS_ADDRESS = "/looping/v3/session/audio_inputs"
V3_AUDIO_INPUTS_REPLY_ADDRESS = "/looping/v3/session/audio_inputs/reply"

# How Live names the routing type of the audio interface's inputs ("Ext. In").
EXTERNAL_PREFIX = "Ext."


class AudioInputsComponent:
    """Owns ``/looping/v3/session/audio_inputs``."""

    def __init__(self, song, emit: Callable[[str, tuple], None]) -> None:
        self._song = song
        self._emit = emit
        self._disconnected = False

    def handle_list(self, args, source_addr=None) -> None:
        if self._disconnected:
            return
        request_id = coerce_str(args[0]) if len(args) > 0 else ""
        self._emit(V3_AUDIO_INPUTS_REPLY_ADDRESS, (request_id, *self._names()))

    def _names(self) -> List[str]:
        try:
            tracks = list(self._song.tracks)
        except _LOM_ERRORS as e:
            logger.warning("AudioInputsComponent: song.tracks raised: %s: %s", type(e).__name__, e)
            return []
        for track in tracks:
            try:
                # A group track reports an audio input it does not have (ADR-410).
                if track.is_foldable or not track.has_audio_input:
                    continue
                if not str(track.input_routing_type.display_name).startswith(EXTERNAL_PREFIX):
                    continue
                return [str(c.display_name) for c in track.available_input_routing_channels]
            except _LOM_ERRORS:
                continue
        return []

    def disconnect(self) -> None:
        self._disconnected = True
