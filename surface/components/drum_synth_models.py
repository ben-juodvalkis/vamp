"""Drum Synth's sound types and models, by parameter name (ADR-574).

A ``DrumSynth`` lists the same 57 parameters whatever it is playing
(measured on Live 12's `80s Drum Synth Kit`, 2026-12-19; the dump is
``docs/reference/instruments/dumps/Drum_Synth.json``): ``Sound Type``
picks one of nine types, each type has its own ``… Model`` chooser, and
each model owns up to three knobs and at most one switch, named after
it (``Kick 90x Attack``, ``HiHat TR Type``). The other models' knobs
stay listed and do nothing.

So which parameters a pad's ``voice1`` … ``voice3`` and ``voiceMode``
move depends on what the pad holds, and is worked out per pad at resolve
time from this table. Everything is by name. The one association not
read off a name is ``Material`` (Marble / Wood / Plastic), taken to be
the Marbles model's from where Live lists it, between the Clap TR and
Marbles knobs.

No Live imports; ``tests/test_drum_synth_models.py`` checks every name
and every model label against the dump.
"""

from __future__ import annotations

from typing import Optional, Tuple

DRUM_SYNTH_CLASS_NAME = "DrumSynth"

#: The parameter that picks the sound type, 0..8.
SOUND_TYPE_PARAM = "Sound Type"

#: How many knobs a model can own (``voice1`` … ``voice3``).
VOICE_KNOBS = 3

#: One model: its label in Live, its knobs in Live's order, its switch.
Model = Tuple[str, Tuple[str, ...], Optional[str]]

#: One sound type: its label, the parameter that picks its model, its models.
SoundType = Tuple[str, str, Tuple[Model, ...]]

SOUND_TYPES: Tuple[SoundType, ...] = (
    ("Kick", "Kick Model", (
        ("Kick 80x", ("Kick 80x Click",), None),
        ("Kick 90x", ("Kick 90x Attack", "Kick 90x Bend"), None),
        ("Kick 78", ("Kick 78 Click", "Kick 78 Bend"), None),
    )),
    ("Snare", "Snare Model", (
        ("Snare TR", ("Snare TR Snap",), None),
        ("Snare Modal", ("Snare Modal Body", "Snare Modal Hiss"), None),
        ("Snare Acoustic", ("Snare Acoustic Tone",), None),
    )),
    ("Rim Shot", "Rim Model", (
        ("Rim TR", (), None),
        ("Zapp", ("Zapp Snap",), None),
    )),
    ("HiHat", "HiHat Model", (
        ("HiHat TR", ("HiHat TR Attack", "HiHat TR Noise"), "HiHat TR Type"),
        ("HiHat Digi", ("HiHat Digi Attack", "HiHat Digi Stereo"), "HiHat Digi Lock"),
        ("Spark", ("Spark Stereo",), None),
    )),
    ("Clap", "Clap Model", (
        ("Clap TR", ("Clap TR Tail", "Clap TR Stereo"), None),
        ("Marbles", ("Marbles Start", "Marbles End"), "Material"),
        ("Guiro", ("Guiro Stroke",), None),
    )),
    ("Tom", "Tom Model", (
        ("Tom 80x", ("Tom 80x Bend", "Tom 80x Click"), None),
        ("Tom 90x", ("Tom 90x Bend",), None),
    )),
    ("Percussion", "Perc Model", (
        ("Simple Drum", ("Simple Noise",), None),
        ("Bongo", ("Bongo Drive",), None),
        ("Timpani", ("Timpani Attack", "Timpani Bend", "Timpani Time"), None),
    )),
    ("Cymbal", "Cymbal Model", (
        ("Cymbal TR", (), None),
        ("Cymbal RH", (), None),
    )),
    ("FX", "FX Model", (
        ("Cow TR", ("Cow TR Reverb",), None),
        ("FM", ("FM Mod Amt", "FM Mod Rate"), None),
        ("Metallic", ("Metallic Smooth", "Metallic Tone"), None),
        ("Liquid", ("Liquid Glide",), None),
    )),
)


def _index(value, count: int) -> Optional[int]:
    """``value`` as an index into ``count`` options, or ``None``."""
    try:
        i = int(round(float(value)))
    except (TypeError, ValueError):
        return None
    return i if 0 <= i < count else None


def model_param_name(sound_type) -> Optional[str]:
    """The parameter that picks the model of ``sound_type`` (0..8)."""
    i = _index(sound_type, len(SOUND_TYPES))
    return None if i is None else SOUND_TYPES[i][1]


def model_for(sound_type, model) -> Optional[Model]:
    """The model a pad is playing, or ``None`` for a type or model the
    table does not hold (a later Live's addition): its ``voice`` rows then
    read nil and the view ghosts them."""
    i = _index(sound_type, len(SOUND_TYPES))
    if i is None:
        return None
    models = SOUND_TYPES[i][2]
    j = _index(model, len(models))
    return None if j is None else models[j]
