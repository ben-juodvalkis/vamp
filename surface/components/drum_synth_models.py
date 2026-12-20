"""Drum Synth's sounds, by parameter name (ADR-574, ADR-575).

A ``DrumSynth`` lists the same 57 parameters whatever it is playing
(measured on Live 12's `80s Drum Synth Kit`, 2026-12-19; the dump is
``docs/reference/instruments/dumps/Drum_Synth.json``): ``Sound Type``
picks one of nine types, and each type has its own ``… Model`` chooser.
A type and its model together are one **sound**, and there are 25.

A pad's ``sound`` row is that pair as one number: its place in
:data:`SOUNDS`, the types in Live's order and each type's models in
theirs. The interface holds the same list to name them
(``drumVirtualMacros/drumSynthModels.ts``). Each model also owns up to
three knobs and at most one switch, named after it (``Kick 90x Attack``,
``HiHat TR Type``); :data:`SOUND_CONTROLS` says which, and the pad rows
:data:`VOICE_FUNCTIONS` are those of the sound the pad is playing. The one
association not read off a name is ``Material`` (Marble / Wood / Plastic),
taken to be the Marbles model's from where Live lists it, between the Clap
TR and Marbles knobs.

No Live imports; ``tests/test_drum_vm_drum_synth.py`` checks every name
against the dump.
"""

from __future__ import annotations

from typing import Dict, Optional, Tuple

DRUM_SYNTH_CLASS_NAME = "DrumSynth"

#: The parameter that picks the sound type, 0..8.
SOUND_TYPE_PARAM = "Sound Type"

#: One sound type: its label, the parameter that picks its model, its models.
SoundType = Tuple[str, str, Tuple[str, ...]]

SOUND_TYPES: Tuple[SoundType, ...] = (
    ("Kick", "Kick Model", ("Kick 80x", "Kick 90x", "Kick 78")),
    ("Snare", "Snare Model", ("Snare TR", "Snare Modal", "Snare Acoustic")),
    ("Rim Shot", "Rim Model", ("Rim TR", "Zapp")),
    ("HiHat", "HiHat Model", ("HiHat TR", "HiHat Digi", "Spark")),
    ("Clap", "Clap Model", ("Clap TR", "Marbles", "Guiro")),
    ("Tom", "Tom Model", ("Tom 80x", "Tom 90x")),
    ("Percussion", "Perc Model", ("Simple Drum", "Bongo", "Timpani")),
    ("Cymbal", "Cymbal Model", ("Cymbal TR", "Cymbal RH")),
    ("FX", "FX Model", ("Cow TR", "FM", "Metallic", "Liquid")),
)

#: Every sound as ``(type index, model index)``; a ``sound`` row's value is
#: a place in this list.
SOUNDS: Tuple[Tuple[int, int], ...] = tuple(
    (t, m) for t, (_label, _chooser, models) in enumerate(SOUND_TYPES) for m in range(len(models))
)

SOUND_MAX = len(SOUNDS) - 1

#: ``Transpose``'s travel either way, in semitones.
PITCH_RANGE = 24

#: The models pitched by ``Tune`` (a percentage); the rest are pitched by
#: ``Transpose`` (semitones). Live and Push show one or the other, never
#: both: read off Push's own Drum Synth bank in Live 13.0b32, 2026-12-19.
TUNE_MODELS = frozenset((
    "Snare TR", "Snare Acoustic", "Rim TR", "Zapp", "HiHat TR", "HiHat Digi", "Spark",
    "Clap TR", "Cymbal TR", "Cymbal RH", "Cow TR",
))

#: The same, as places in :data:`SOUNDS`.
TUNE_SOUNDS = frozenset(i for i, (t, m) in enumerate(SOUNDS) if SOUND_TYPES[t][2][m] in TUNE_MODELS)

#: What each model has to itself: its knobs (all 0..1), in Live's order, and
#: its switch. The other models' knobs stay listed and do nothing.
SOUND_CONTROLS: Dict[str, Tuple[Tuple[str, ...], Optional[str]]] = {
    "Kick 80x": (("Kick 80x Click",), None),
    "Kick 90x": (("Kick 90x Attack", "Kick 90x Bend"), None),
    "Kick 78": (("Kick 78 Click", "Kick 78 Bend"), None),
    "Snare TR": (("Snare TR Snap",), None),
    "Snare Modal": (("Snare Modal Body", "Snare Modal Hiss"), None),
    "Snare Acoustic": (("Snare Acoustic Tone",), None),
    "Rim TR": ((), None),
    "Zapp": (("Zapp Snap",), None),
    "HiHat TR": (("HiHat TR Attack", "HiHat TR Noise"), "HiHat TR Type"),
    "HiHat Digi": (("HiHat Digi Attack", "HiHat Digi Stereo"), "HiHat Digi Lock"),
    "Spark": (("Spark Stereo",), None),
    "Clap TR": (("Clap TR Tail", "Clap TR Stereo"), None),
    "Marbles": (("Marbles Start", "Marbles End"), "Material"),
    "Guiro": (("Guiro Stroke",), None),
    "Tom 80x": (("Tom 80x Bend", "Tom 80x Click"), None),
    "Tom 90x": (("Tom 90x Bend",), None),
    "Simple Drum": (("Simple Noise",), None),
    "Bongo": (("Bongo Drive",), None),
    "Timpani": (("Timpani Attack", "Timpani Bend", "Timpani Time"), None),
    "Cymbal TR": ((), None),
    "Cymbal RH": ((), None),
    "Cow TR": (("Cow TR Reverb",), None),
    "FM": (("FM Mod Amt", "FM Mod Rate"), None),
    "Metallic": (("Metallic Smooth", "Metallic Tone"), None),
    "Liquid": (("Liquid Glide",), None),
}

#: The pad functions a sound's own controls are: its first, second and third
#: knob and its switch.
VOICE_FUNCTIONS = ("voice1", "voice2", "voice3", "voiceMode")

#: The last index of the longest switch (``Material``, three options).
VOICE_MODE_MAX = 2


def _voice_params() -> Dict[str, Tuple[Optional[str], ...]]:
    table: Dict[str, Tuple[Optional[str], ...]] = {}
    controls = [SOUND_CONTROLS[SOUND_TYPES[t][2][m]] for t, m in SOUNDS]
    for slot, function in enumerate(VOICE_FUNCTIONS[:3]):
        table[function] = tuple(knobs[slot] if slot < len(knobs) else None for knobs, _switch in controls)
    table["voiceMode"] = tuple(switch for _knobs, switch in controls)
    return table


#: Voice function → the parameter it is on each of :data:`SOUNDS`, or ``None``.
VOICE_PARAMS = _voice_params()

_SOUND_INDEX: Dict[Tuple[int, int], int] = {pair: i for i, pair in enumerate(SOUNDS)}


def sound_index(sound_type, model) -> Optional[int]:
    """The sound a type and a model make, or ``None`` for a pair the list
    does not hold (a later Live's addition) or a value that is no number."""
    try:
        return _SOUND_INDEX.get((int(round(float(sound_type))), int(round(float(model)))))
    except (TypeError, ValueError, OverflowError):
        return None


def model_param_name(sound_type) -> Optional[str]:
    """The parameter that picks the model of ``sound_type`` (0..8)."""
    try:
        i = int(round(float(sound_type)))
    except (TypeError, ValueError, OverflowError):
        return None
    return SOUND_TYPES[i][1] if 0 <= i < len(SOUND_TYPES) else None
